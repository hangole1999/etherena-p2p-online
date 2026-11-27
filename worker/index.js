import { relayChat } from './chat.js';
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
async function boundedBody(req){const r=req.body?.getReader();if(!r)return '';let size=0,text='';const decoder=new TextDecoder();for(;;){const{done,value}=await r.read();if(done)return text+decoder.decode();size+=value.byteLength;if(size>64){await r.cancel();return null;}text+=decoder.decode(value,{stream:true});}}
function withCors(response,cors){const result=new Response(response.body,response);for(const[k,v]of Object.entries(cors))result.headers.set(k,v);return result;}
export default {

async fetch(req,env){
    const headers=new Headers(req.headers);headers.delete('X-Jammit-Verified-Player');req=new Request(req,{headers});

 const u=new URL(req.url),origin=req.headers.get('Origin')||'';
 if(u.pathname==='/health'&&req.method==='GET')return json({service:'etherena-arena',version:'0.11.6',protocol:4});
 if(!env.ALLOWED_ORIGINS.split(',').includes(origin))return json({error:'Forbidden'},403);
 const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin'};
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(u.search)return withCors(json({error:'Invalid request'},400),cors);
 let response;
 if(req.method==='POST'&&(u.pathname==='/rooms'||/^\/rooms\/[A-Z2-9]{8}\/join$/.test(u.pathname))){
  if(Number(req.headers.get('Content-Length')||0)>64)return withCors(json({error:'Request too large'},413),cors);
  const text=await boundedBody(req);if(text===null)return withCors(json({error:'Request too large'},413),cors);if(text!=='{}')return withCors(json({error:'Invalid request'},400),cors);
  const key=await hash(req.headers.get('CF-Connecting-IP')||'local');
  const gate=env.ROOMS.get(env.ROOMS.idFromName('gate-'+key));
  const allowed=await gate.fetch('https://internal/limit',{method:'POST'});
  if(!allowed.ok)response=json({error:'요청이 많아요. 잠시 후 다시 시도해 주세요.'},429);
  else if(u.pathname==='/rooms'){
   const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',bytes=crypto.getRandomValues(new Uint8Array(8)),code=Array.from(bytes,b=>chars[b%32]).join('');
   const r=await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch('https://internal/create',{method:'POST'});
   response=r.ok?json({...await r.json(),code}):r;
  }else response=await env.ROOMS.get(env.ROOMS.idFromName(u.pathname.split('/')[2])).fetch('https://internal/join',{method:'POST'});
 }else if(req.method==='GET'&&/^\/rooms\/[A-Z2-9]{8}\/socket$/.test(u.pathname)){
  if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'WebSocket required'},426);
  return env.ROOMS.get(env.ROOMS.idFromName(u.pathname.split('/')[2])).fetch(new Request('https://internal/socket',req));
 }else response=json({error:'Not found'},404);
 return withCors(response,cors);
}};
// Phones drop the socket while someone pastes the invite into another app (0.11.0): keep the
// room and the role for this long instead of telling the other player they left.
const RECONNECT_GRACE_MS=180000;
const WIRES=['arena-v1','arena-v2','arena-v3','arena-v4'];
// arena-v4 only adds the 'away' notice; v3 and v4 browsers play together.
const compatible=(a,b)=>a===b||['arena-v3','arena-v4'].includes(a)&&['arena-v3','arena-v4'].includes(b);
export class Room{
 constructor(ctx){this.ctx=ctx;this.queue=Promise.resolve();this.pending=0;}
 async fetch(req){
  if(this.pending>=32)return json({error:'Busy'},429);this.pending++;
  const previous=this.queue;let release=()=>{};this.queue=new Promise(r=>{release=()=>r(undefined);});await previous;
  try{return await this.handle(req);}finally{this.pending--;release();}
 }
 async handle(req){
  const path=new URL(req.url).pathname;
  if(path==='/limit'){
   const ok=await this.ctx.storage.transaction(async tx=>{const now=Date.now();let r=await tx.get('limit')||{at:now,count:0};if(now-r.at>60000)r={at:now,count:0};if(r.count>=6)return false;r.count++;await tx.put('limit',r);return true;});
   await this.ctx.storage.setAlarm(Date.now()+120000);return json({ok},ok?200:429);
  }
  let meta=await this.ctx.storage.get('meta');
  if(path==='/create'){
   if(meta)return json({error:'Retry'},409);const t=token();meta={host:await hash(t),guest:'',created:Date.now(),reserved:0};await this.ctx.storage.put('meta',meta);await this.ctx.storage.setAlarm(Date.now()+3600000);return json({token:t});
  }
  if(!meta||Date.now()-meta.created>3600000)return json({error:'방이 없거나 만료되었어요.'},404);
  if(path==='/join'){
   if(!this.live('host').length&&!((meta.away?.host??0)>Date.now()))return json({error:'방장이 아직 연결되지 않았어요.'},409);
   if(this.live('guest').length||meta.guestJoined||meta.guest&&Date.now()-meta.reserved<30000)return json({error:'방이 가득 찼어요.'},409);
   const t=token();meta.guest=await hash(t);meta.reserved=Date.now();await this.ctx.storage.put('meta',meta);return json({token:t});
  }
  if(path!=='/socket')return json({error:'Not found'},404);
  const p=(req.headers.get('Sec-WebSocket-Protocol')||'').split(',').map(x=>x.trim());
  if(p.length!==2||!WIRES.includes(p[0])||! /^[a-f0-9]{64}$/.test(p[1]))return json({error:'Unauthorized'},401);
  // A guest who already joined may come back with the same token (after an app switch).
  const h=await hash(p[1]),role=h===meta.host?'host':h===meta.guest&&(meta.guestJoined||Date.now()-meta.reserved<30000)?'guest':null;
  if(!role)return json({error:'Unauthorized'},401);
  if(role==='host'){if(!this.live('host').length){meta.wire=p[0];}else if(!compatible(p[0],meta.wire??'arena-v1'))return json({error:'Unauthorized'},401);}else if(!compatible(p[0],meta.wire??'arena-v1'))return json({error:'게임 버전이 달라요. 양쪽을 새로고침하세요.'},409);
  // The same player reconnecting replaces a stale socket that has not noticed the drop yet.
  for(const old of this.live(role)){const b=old.deserializeAttachment();b.replaced=true;old.serializeAttachment(b);try{old.close(4001,'Replaced');}catch{}}
  if(role==='guest')meta.guestJoined=true;if(meta.away)delete meta.away[role];await this.ctx.storage.put('meta',meta);
  const pair=new WebSocketPair();this.ctx.acceptWebSocket(pair[1],[role]);pair[1].serializeAttachment({role,wire:p[0],window:Date.now(),count:0,ice:0,generation:0});
  pair[1].send(JSON.stringify({type:'welcome'}));
  const other=role==='host'?'guest':'host';if(p[0]==='arena-v4'&&(meta.away?.[other]??0)>Date.now()&&!this.live(other).length)pair[1].send(JSON.stringify({type:'away',until:meta.away[other]}));
  if(this.live('host').length&&this.live('guest').length)for(const s of this.live())s.send(JSON.stringify({type:'peer'}));
  return new Response(null,{status:101,webSocket:pair[0],headers:{'Sec-WebSocket-Protocol':p[0]}});
 }
 /** Open sockets that were not replaced by the same player's reconnect. */
 live(tag){return this.ctx.getWebSockets(tag).filter(ws=>{try{return ws.readyState!==2&&ws.readyState!==3&&!ws.deserializeAttachment()?.replaced;}catch{return false;}});}
 async webSocketMessage(ws,data){
  const a=ws.deserializeAttachment();if(typeof data!=='string'||data.length>32768){ws.close(1009,'Packet rejected');return;}
  if(Date.now()-a.window>10000){a.window=Date.now();a.count=0;}if(++a.count>150){ws.close(1008,'Rate limited');return;}
  let m;try{m=JSON.parse(data);}catch{ws.close(1008,'Packet rejected');return;}
  const packet=m&&typeof m==='object'&&!Array.isArray(m);
  if(packet&&m.type==='chat'){
   ws.serializeAttachment(a);
   // Refresh a legacy unsafe display before its slot becomes a chat author. Keep its stored source.
   relayChat(this.ctx,ws,m);return;
  }
  if(packet&&m.type==='bye'){a.bye=true;ws.serializeAttachment(a);return;} // Leaving on purpose: end the room at once.
  const modern=a.wire!=='arena-v1';
  const generation=modern&&Number.isInteger(m?.generation)&&m.generation>=1&&m.generation<=3;
  const isDescription=packet&&m.type===(a.role==='host'?'offer':'answer')&&typeof m.sdp==='string'&&m.sdp.length<30000&&Object.keys(m).every(k=>['type','sdp',...(modern?['generation']:[])].includes(k));
  if(isDescription&&modern&&generation&&m.generation>a.generation){a.generation=m.generation;a.ice=0;}
  const c=m?.candidate;
  const isIce=packet&&m.type==='ice'&&c&&typeof c==='object'&&!Array.isArray(c)&&typeof c.candidate==='string'&&c.candidate.length<4096&&Object.keys(c).every(k=>['candidate','sdpMid','sdpMLineIndex','usernameFragment'].includes(k))&&(c.sdpMid==null||typeof c.sdpMid==='string'&&c.sdpMid.length<=128)&&(c.sdpMLineIndex==null||Number.isInteger(c.sdpMLineIndex)&&c.sdpMLineIndex>=0&&c.sdpMLineIndex<=100)&&(c.usernameFragment==null||typeof c.usernameFragment==='string'&&c.usernameFragment.length<=256)&&Object.keys(m).every(k=>['type','candidate',...(modern?['generation']:[])].includes(k));
  if(isIce&&modern&&generation&&m.generation>a.generation){a.generation=m.generation;a.ice=0;}
  const valid=packet&&(!modern||generation)&&(isDescription||isIce&&++a.ice<=128);
  ws.serializeAttachment(a);if(!valid){ws.close(1008,'Packet rejected');return;}
  for(const peer of this.live(a.role==='host'?'guest':'host'))try{peer.send(JSON.stringify(m));}catch{}
 }
 async webSocketClose(ws,code,reason){try{ws.close(code,reason);}catch{};
  const a=ws.deserializeAttachment()||{};if(a.replaced)return;
  const meta=await this.ctx.storage.get('meta');if(!meta)return;
  if(this.live(a.role).length)return; // The same player already came back.
  // Older browsers (before arena-v4) cannot reconnect: their close still ends the room.
  if(a.bye||a.wire!=='arena-v4'||code===1008||code===1009){await this.endRoom();return;}
  // Dropped, not left: keep the room and the role for the grace; tell newer browsers why.
  const until=Date.now()+RECONNECT_GRACE_MS;meta.away={...(meta.away||{}),[a.role]:until};await this.ctx.storage.put('meta',meta);
  for(const peer of this.live())if(peer.deserializeAttachment()?.wire==='arena-v4')try{peer.send(JSON.stringify({type:'away',until}));}catch{}
  await this.ctx.storage.setAlarm(Math.min(meta.created+3600000,until));}
 async endRoom(){for(const peer of this.live())try{peer.send(JSON.stringify({type:'left'}));peer.close(1000,'Peer left');}catch{};await this.ctx.storage.deleteAll();}
 async webSocketError(ws){ws.close(1011,'Connection lost');}
 async alarm(){const meta=await this.ctx.storage.get('meta'),now=Date.now();
  if(!meta||now-meta.created>=3600000){for(const ws of this.ctx.getWebSockets())ws.close(1000,'Room expired');await this.ctx.storage.deleteAll();return;}
  const expired=Object.entries(meta.away||{}).some(([role,until])=>until<=now&&!this.live(role).length);
  if(expired){await this.endRoom();return;}
  const next=Math.min(meta.created+3600000,...Object.values(meta.away||{}).filter(v=>v>now));await this.ctx.storage.setAlarm(next);}
}
