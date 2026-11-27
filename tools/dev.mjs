import {spawn} from 'node:child_process';
const children=[];let closing=false;
function stop(code=0){if(closing)return;closing=true;for(const child of children)child.kill('SIGTERM');process.exitCode=code;}
for(const [tool,args]of [['wrangler',['dev','--config','worker/wrangler.jsonc','--local','--port','8894']],['vite',[]]]){
 const child=spawn(process.execPath,[tool==='vite'?'node_modules/vite/bin/vite.js':'node_modules/wrangler/bin/wrangler.js',...args],{stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_WRITE_LOGS:'false'}});children.push(child);
 child.on('error',error=>{console.error(error.message);stop(1);});child.on('exit',code=>{if(!closing)stop(code??1);});
}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
