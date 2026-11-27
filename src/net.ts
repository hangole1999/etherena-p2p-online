import { acceptPlayerIdentities, clearPlayerIdentities, identitySignalBase, playerNickname, hasPlayerAccount } from './player-identity.ts';
import { InputBuffer, canonical } from './core.ts';
import { createGame, step, validRules, snapshot, type Game, type Rules } from './sim.ts';
export const WIRE = 6;
const PROFILE = { id: 'etherena-arena', version: WIRE, tickHz: 35, slots: 2, mask: 1023 };
export const DELAYS = [2, 4, 6, 8] as const;
export const SIGNAL = import.meta.env.VITE_SIGNAL_URL || location.origin+'/signal';
function checksum(g: Game) {
  let h = 2166136261;
  for (const ch of canonical(snapshot(g))) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(16);
}
/** How long a dropped room connection or a player in another app may take to come back (0.11.0). */
export const RECONNECT_GRACE_MS = 180_000;
const integer = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && Number(v) >= min && Number(v) <= max;
export type ChatMessage = { id: number; slot: number; text: string; at: number };
type State = 'connecting' | 'waiting' | 'lobby' | 'starting' | 'playing' | 'closed';
export class Online {
  game: Game | null = null;
  code = '';
  running = false;
  localPaused = false;
  remotePaused = false;
  localReady = false;
  remoteReady = false;
  failure = '';
  state: State = 'connecting';
  slot = 0;
  round = 0;
  agreedTick = 0;
  rtt: number | null = null;
  delay: number;
  rules: Rules;
  signalingLost = false;
  private pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
  private ws: WebSocket | null = null;
  private channel: RTCDataChannel | null = null;
  private buffer = new InputBuffer(PROFILE, 128);
  private sent = -1;
  private roundDelay = 4;
  private hashes = new Map<number, string>();
  private pendingHashes = new Map<number, string>();
  private request = new AbortController();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private monitorTimer: ReturnType<typeof setInterval> | null = null;
  private now: () => number;
  private lastInbound = 0;
  private packetWindow = 0;
  private packets = 0;
  private lastProgress = 0;
  private lastPing = -Infinity;
  private pingId = 0;
  private pings = new Map<number, number>();
  private disconnectedAt: number | null = null;
  private generation = 0;
  private remoteGeneration = 0;
  private localSdp: string | null = null;
  private offered = false;
  private setupReceived = false;
  private restartStarted = false;
  private negotiating = false;
  private signals = Promise.resolve();
  private pendingIce: { generation: number; candidate: RTCIceCandidateInit }[] = [];
  private revision = 1;
  private pendingFighter: number | null = null;
  private status: (s: string) => void;
  private connectCalled = false;
  /** Room credential, kept in memory only, to resume the same seat after the socket drops. */
  private token = '';
  private lostSince = 0;
  private reconnectTries = 0;
  private refusals = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private hidden = false;
  /** The other player's socket dropped (server notice) or they paused while hidden. */
  peerAway = false;
  private peerAwaySince = 0;
  onChat: ((message: ChatMessage) => void) | null = null;
  private chatId = 0;
  private chatPending = new Map<number, { resolve: () => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private chatSeen = [0, 0];
  get chatAvailable() { return !!this.connected && !this.signalingLost && this.ws?.readyState === 1; }
  sendChat(text: string): Promise<void> {
    if (!this.chatAvailable) return Promise.reject(new Error('채팅 연결을 사용할 수 없어요.'));
    if (!text.trim() || text.length > 240) return Promise.reject(new Error('메시지는 1~240자로 입력하세요.'));
    if (this.chatPending.size || this.ws!.bufferedAmount > 16384) return Promise.reject(new Error('전송 중이에요. 잠시 후 다시 보내세요.'));
    const id = ++this.chatId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.chatPending.delete(id); reject(new Error('전송을 확인하지 못했어요. 상대에게 도착했을 수 있어요.')); }, 8000);
      this.chatPending.set(id, { resolve, reject, timer });
      try { this.ws!.send(JSON.stringify({ type: 'chat', id, text })); }
      catch { this.finishChat(id, new Error('전송하지 못했어요. 연결을 확인하세요.')); }
    });
  }
  private finishChat(id: number, error?: Error) {
    const pending = this.chatPending.get(id); if (!pending) return;
    clearTimeout(pending.timer); this.chatPending.delete(id);
    if (error) pending.reject(error); else pending.resolve();
  }
  constructor(rules: Rules, status: (s: string) => void, options: { delay?: number; now?: () => number } = {}) {
    if (!validRules(rules)) throw new Error('Invalid match settings');
    this.rules = structuredClone(rules);
    this.delay = options.delay ?? 4;
    if (!DELAYS.includes(this.delay as 2)) throw new Error('Invalid input delay');
    this.status = status;
    this.now = options.now ?? (() => performance.now());
    this.pc.onicecandidate = e => {
      if (!this.failure && e.candidate && this.localSdp) {
        const candidate = e.candidate.toJSON();
        if (this.matchesUfrag(candidate, this.localSdp)) this.signal({ type: 'ice', generation: this.generation, candidate });
      }
    };
    this.pc.onconnectionstatechange = () => {
      if (this.failure) return;
      if (this.pc.connectionState === 'connected') { this.disconnectedAt = null; this.restartStarted = false; }
      else if (['disconnected', 'failed'].includes(this.pc.connectionState)) this.disconnectedAt ??= this.now();
      else if (this.pc.connectionState === 'closed') this.fail('대전 연결이 종료됐어요. 새 방에서 다시 시작해 주세요.');
    };
    this.pc.ondatachannel = e => this.attach(e.channel);
  }
  get connected() { return !this.failure && this.channel?.readyState === 'open'; }
  get canConfigure() { return !!this.connected && (!this.slot || this.setupReceived) && this.state !== 'starting' && (!this.game || this.game.phase === 'over'); }
  get stalled() { return this.running && !this.localPaused && !this.remotePaused && this.now() - this.lastProgress > 600; }
  get message() {
    if (this.failure) return this.failure;
    if (this.peerAway && !this.connected) return '상대가 잠깐 다른 앱에 있어요 · 돌아오면 이어집니다';
    if (this.disconnectedAt !== null) return this.remotePaused ? '상대가 잠깐 다른 앱에 있어요 · 돌아오면 이어집니다' : '연결이 불안정해요. 연결을 복구하는 중…';
    if (this.lostSince && !this.running) return '방 서버에 다시 연결하는 중…';
    if (this.running) {
      if (this.remotePaused || this.localPaused) return this.remotePaused ? '상대가 일시정지했어요.' : '일시정지 중';
      if (this.stalled) return '상대 입력을 기다리는 중…';
      return `${this.game?.phase === 'over' ? '대전 종료 · 재대전 준비 가능' : '온라인 대전'} · ${this.rtt === null ? '지연 측정 중' : '왕복 ' + Math.round(this.rtt) + 'ms'} · 입력 ${this.delay}틱${this.signalingLost ? ' · 방 서버 연결 끊김' : ''}`;
    }
    if (this.state === 'lobby') return this.localReady ? '준비 완료 · 상대 준비를 기다려요.' : '경기 조건을 확인하고 준비 완료를 누르세요.';
    if (this.state === 'waiting') return '초대 코드 ' + this.code + ' · 친구를 기다리는 중';
    if (this.state === 'starting') return '양쪽 준비 완료 · 경기를 시작하는 중…';
    return '상대와 연결하는 중…';
  }
  private clearTimer() { if (this.timer !== null) clearTimeout(this.timer); this.timer = null; }
  private deadline(ms: number, text: string) { this.clearTimer(); this.timer = setTimeout(() => this.fail(text), ms); }
  async connect(code?: string) {
    clearPlayerIdentities();
    if (this.connectCalled || this.failure) throw new Error('이미 시작하거나 종료된 연결입니다.');
    if (code && !/^[A-Z2-9]{8}$/.test(code)) throw new Error('8자리 초대 코드를 확인해 주세요.');
    this.connectCalled = true;
    this.slot = code ? 1 : 0;
    this.status(code ? '방에 연결 중…' : '초대 방 만드는 중…');
    this.deadline(12000, '방 서버 응답 시간이 초과됐어요. 다시 시도해 주세요.');
    try {
      const res = await fetch(identitySignalBase(SIGNAL) + (code ? '/rooms/' + encodeURIComponent(code) + '/join' : '/rooms'), {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: this.request.signal
      });
      if (this.failure) throw new Error(this.failure);
      const data = await res.json();
      if (this.failure) throw new Error(this.failure);
      if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : '방 연결 실패');
      if (!data || typeof data !== 'object') throw new Error('잘못된 방 응답입니다.');
      if (!/^[a-f0-9]{64}$/.test(data.token) || !/^[A-Z2-9]{8}$/.test(code || data.code)) throw new Error('잘못된 방 응답입니다.');
      this.code = code || data.code;
      this.token = data.token;
      this.openSocket();
    } catch (e) {
      if (!this.failure) this.fail(e instanceof Error ? e.message : '방 연결 실패');
      throw new Error(this.failure === '종료' ? '연결 취소' : this.failure);
    }
  }
  private openSocket() {
    const ws = this.ws = new WebSocket(identitySignalBase(SIGNAL).replace(/^http/, 'ws') + '/rooms/' + this.code + '/socket', ['arena-v4', this.token]);
    let opened = false;
    ws.onopen = () => {
      if (this.failure || this.ws !== ws) { ws.close(); return; }
      opened = true; this.refusals = 0;
      if (this.lostSince) {
        // Back on the room server after an app switch: chat and ICE restarts work again.
        this.lostSince = 0; this.reconnectTries = 0; this.signalingLost = false;
        this.status(this.message); return;
      }
      this.clearTimer();
      this.state = this.slot ? 'connecting' : 'waiting';
      if (this.slot) this.deadline(45000, 'P2P 연결 시간이 초과됐어요. 새 방에서 다시 시도해 주세요.');
      this.status(this.message);
    };
    ws.onmessage = e => {
      if (this.ws !== ws) return;
      // SDP/ICE mutations must never race each other across await boundaries.
      this.signals = this.signals.then(() => this.handleSignal(e.data)).catch(() => {
        if (!this.failure) this.fail('연결 정보를 처리하지 못했어요. 새 방에서 다시 시도해 주세요.');
      });
    };
    ws.onerror = ws.onclose = () => {
      if (this.failure || this.ws !== ws) return;
      ws.onerror = ws.onclose = ws.onmessage = ws.onopen = null;
      this.lost(opened);
    };
  }
  /** The room socket dropped (often a phone in another app): reconnect with the same token. */
  private lost(opened: boolean) {
    if (this.failure) return;
    const now = this.now();
    if (!this.lostSince) this.lostSince = now;
    if (!opened) this.refusals++;
    if (this.running && this.connected) this.signalingLost = true;
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (now - this.lostSince > RECONNECT_GRACE_MS || (online && !this.hidden && this.refusals >= 8)) {
      if (this.connected) { this.signalingLost = true; this.status(this.message); return; }
      this.fail('방 서버 연결이 종료됐어요. 새 방에서 다시 시작해 주세요.'); return;
    }
    this.status(this.message);
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; if (!this.failure) this.openSocket(); }, Math.min(10000, 1000 * 2 ** Math.min(this.reconnectTries++, 4)));
  }
  /**
   * Window hidden/visible. Outside a match the other player is told we paused (inside a match
   * the menu pause already does). Our own time away does not count as the other's silence.
   */
  setAway(hidden: boolean) {
    if (this.failure) return;
    this.hidden = hidden;
    if (!this.running && this.connected) { this.localPaused = hidden; this.send({ type: 'pause', round: this.round, value: hidden }); }
    if (!hidden) {
      const now = this.now();
      this.lastInbound = now; this.lastProgress = now;
      if (this.disconnectedAt !== null) this.disconnectedAt = now;
      this.resume();
    }
  }
  /** Page visible again or network back: reconnect the room socket right away. */
  resume() {
    if (this.failure || !this.lostSince || !this.token) return;
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null; this.reconnectTries = 0; this.refusals = 0;
    this.openSocket();
  }
  private signal(value: unknown) {
    if (this.failure || this.ws?.readyState !== 1) return false;
    try { this.ws.send(JSON.stringify(value)); return true; } catch { return false; }
  }
  private matchesUfrag(candidate: RTCIceCandidateInit, sdp?: string) {
    return !candidate.usernameFragment || !sdp || sdp.includes('a=ice-ufrag:' + candidate.usernameFragment + '\r\n');
  }
  private async flushIce() {
    const pending = this.pendingIce.splice(0);
    for (const p of pending) {
      if (this.failure) return;
      if (p.generation === this.generation && this.matchesUfrag(p.candidate, this.pc.remoteDescription?.sdp)) await this.pc.addIceCandidate(p.candidate);
      else if (p.generation > this.generation) this.pendingIce.push(p);
    }
  }
  private async offer(restart = false) {
    if (this.failure || this.negotiating || this.slot || (restart && this.generation >= 3)) return;
    this.negotiating = true;
    try {
      this.generation++; this.localSdp = null;
      const offer = await this.pc.createOffer({ iceRestart: restart });
      if (this.failure) return;
      this.localSdp = offer.sdp ?? null;
      await this.pc.setLocalDescription(offer);
      if (this.failure) return;
      if (!this.signal({ type: 'offer', sdp: offer.sdp, generation: this.generation })) throw new Error('Signal unavailable');
    } finally { this.negotiating = false; }
  }
  private async handleSignal(raw: unknown) {
    if (this.failure) return;
    if (typeof raw !== 'string' || raw.length > 32768) throw new Error('Signal packet');
    const m = JSON.parse(raw);
    if (acceptPlayerIdentities(m)) { this.status(this.message); return; }
    if (m.type === 'welcome') return;
    if (m.type === 'away') {
      // The other player's room connection dropped; wait for them instead of timing out.
      this.peerAway = true; this.peerAwaySince = this.now();
      if (!this.connected) this.deadline(RECONNECT_GRACE_MS, '상대가 돌아오지 않았어요. 새 방에서 다시 시작해 주세요.');
      this.status(this.message); return;
    }
    if (m.type === 'chat-error') {
      if (integer(m.id, 0, 0x7fffffff)) this.finishChat(m.id, new Error(m.reason === 'rate' ? '메시지가 너무 빨라요. 잠시 후 다시 보내세요.' : m.reason === 'unavailable' ? '상대와 연결된 뒤 보내세요.' : '보낼 수 없는 메시지예요. 내용을 확인하세요.'));
      return;
    }
    if (m.type === 'chat') {
      if (!integer(m.id, 1, 0x7fffffff) || ![0, 1].includes(m.slot) || typeof m.text !== 'string' || m.text.length > 240 || !Number.isSafeInteger(m.at)) return;
      if (m.slot === this.slot) this.finishChat(m.id);
      if (m.id <= this.chatSeen[m.slot]) return;
      this.chatSeen[m.slot] = m.id;
      this.onChat?.({ id: m.id, slot: m.slot, text: m.text, at: m.at });
      return;
    }
    if (m.type === 'left') {
      // The existing DataChannel can outlive a lost signaling socket.
      if (this.running && this.connected) { this.signalingLost = true; return; }
      this.fail('상대가 방을 나갔어요. 새 방에서 다시 시작해 주세요.'); return;
    }
    if (m.type === 'peer') {
      // Both back on the room server: a link that died meanwhile may try one more ICE restart.
      if (!this.slot && this.offered && this.disconnectedAt !== null) this.restartStarted = false;
      if (this.peerAway) {
        this.peerAway = false;
        if (this.slot && !this.connected) this.deadline(45000, 'P2P 연결 시간이 초과됐어요. 새 방에서 다시 시도해 주세요.');
        this.status(this.message);
      }
      if (!this.offered && !this.slot) {
        this.offered = true;
        this.deadline(45000, 'P2P 연결 시간이 초과됐어요. 다른 네트워크 또는 새 방으로 다시 시도해 주세요.');
        this.attach(this.pc.createDataChannel('inputs', { ordered: true }));
        await this.offer();
      }
      return;
    }
    if (!integer(m.generation, 1, 3)) throw new Error('ICE generation');
    if (m.generation < this.generation) return;
    if (m.type === 'offer' && this.slot && m.generation <= this.generation + 1 && typeof m.sdp === 'string') {
      this.generation = m.generation; this.localSdp = null;
      await this.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
      if (this.failure) return;
      this.remoteGeneration = m.generation;
      await this.flushIce();
      if (this.failure) return;
      const answer = await this.pc.createAnswer();
      if (this.failure) return;
      this.localSdp = answer.sdp ?? null;
      await this.pc.setLocalDescription(answer);
      if (!this.failure) this.signal({ type: 'answer', sdp: answer.sdp, generation: this.generation });
    } else if (m.type === 'answer' && !this.slot && m.generation === this.generation && typeof m.sdp === 'string') {
      await this.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
      if (!this.failure) { this.remoteGeneration = m.generation; await this.flushIce(); }
    } else if (m.type === 'ice' && m.generation <= this.generation + 1 && typeof m.candidate?.candidate === 'string') {
      if (m.generation === this.generation && this.remoteGeneration === m.generation && this.pc.remoteDescription) {
        if (this.matchesUfrag(m.candidate, this.pc.remoteDescription.sdp)) await this.pc.addIceCandidate(m.candidate);
      } else {
        if (this.pendingIce.length >= 128) throw new Error('ICE queue limit');
        this.pendingIce.push({ generation: m.generation, candidate: m.candidate });
      }
    } else throw new Error('Signal state');
  }
  private send(value: unknown) {
    if (!this.connected || this.failure) return false;
    try {
      if (this.channel!.bufferedAmount > 65536) throw new Error('Buffer limit');
      this.channel!.send(JSON.stringify(value)); return true;
    } catch { this.fail('대전 데이터를 전송하지 못했어요. 새 방에서 다시 시도해 주세요.'); return false; }
  }
  private setup() { this.send({ type: 'setup', round: this.round, version: WIRE, revision: this.revision, rules: this.rules, delay: this.delay }); }
  setRules(rules: Rules, delay = this.delay) {
    if (this.slot || this.failure || this.state === 'starting' || this.game && this.game.phase !== 'over' || !validRules(rules) || !DELAYS.includes(delay as 2)) return false;
    this.rules = structuredClone(rules); this.delay = delay; this.revision++;
    this.localReady = this.remoteReady = false;
    if (this.connected) this.setup();
    return true;
  }
  chooseFighter(value: number) {
    if (!this.slot || !this.canConfigure || ![0, 1].includes(value)) return false;
    return this.send({ type: 'fighter', round: this.round, value });
  }
  ready(value = !this.localReady) {
    if (!this.canConfigure) return false;
    this.localReady = value;
    this.send({ type: 'ready', round: this.round, revision: this.revision, value });
    this.tryStart(); return true;
  }
  private tryStart() {
    if (this.slot || !this.canConfigure || !this.localReady || !this.remoteReady) return;
    this.init(this.round + 1);
    this.send({ type: 'start', version: WIRE, revision: this.revision, round: this.round });
  }
  private init(round: number) {
    this.round = round;
    this.game = createGame(this.rules);
    this.roundDelay = this.delay;
    this.buffer = new InputBuffer(PROFILE, 128);
    for (let t = 0; t < this.delay; t++) for (let slot = 0; slot < 2; slot++) this.buffer.accept({ tick: t, slot, buttons: 0 });
    this.sent = this.delay - 1;
    this.hashes.clear(); this.pendingHashes.clear(); this.agreedTick = 0;
    this.localReady = this.remoteReady = this.localPaused = this.remotePaused = false;
    this.running = false; this.state = 'starting';
    this.lastProgress = this.now();
    this.deadline(12000, '상대의 경기 시작 확인이 지연됐어요. 새 방에서 다시 시작해 주세요.');
  }
  private attach(ch: RTCDataChannel) {
    if (this.failure || this.channel) { ch.close(); return; }
    this.channel = ch;
    ch.onopen = () => {
      if (this.failure) return;
      this.clearTimer(); this.state = 'lobby'; this.lastInbound = this.now();
      this.monitorTimer = setInterval(() => this.monitor(), 500);
      if (!this.slot) this.setup(); else this.send({ type: 'hello', version: WIRE });
      this.send({ type: 'pause', round: this.round, value: this.localPaused });
      this.status(this.message);
    };
    ch.onerror = () => this.fail('대전 연결 오류가 발생했어요. 새 방에서 다시 시도해 주세요.');
    ch.onclose = () => { if (!this.failure) this.fail('상대가 대전을 나갔거나 연결이 종료됐어요.'); };
    ch.onmessage = e => {
      if (this.failure) return;
      try {
        const now = this.now();
        if (now - this.packetWindow >= 1000) { this.packetWindow = now; this.packets = 0; }
        if (++this.packets > 256) throw new Error('Packet rate');
        if (typeof e.data !== 'string' || e.data.length > 4096) throw new Error('Packet size');
        const m = JSON.parse(e.data);
        if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error('Packet type');
        this.receive(m); this.lastInbound = this.now();
      } catch { if (!this.failure) this.fail('대전 데이터가 올바르지 않아요. 양쪽을 새로고침한 뒤 새 방을 사용해 주세요.'); }
    };
  }
  private receive(m: any) {
    if (['hello', 'setup', 'start'].includes(m.type) && m.version !== WIRE) {
      this.fail('게임 버전이 달라요. 양쪽을 새로고침한 뒤 새 방을 사용해 주세요.'); return;
    }
    if (m.type === 'ping' && integer(m.id, 0, 0x7fffffff)) { this.send({ type: 'pong', id: m.id }); return; }
    if (m.type === 'pong' && integer(m.id, 0, 0x7fffffff)) {
      const at = this.pings.get(m.id);
      if (at !== undefined) { const rtt = this.now() - at; this.rtt = this.rtt === null ? rtt : this.rtt * .7 + rtt * .3; this.pings.delete(m.id); }
      return;
    }
    if (['setup', 'fighter', 'ready', 'pause'].includes(m.type)) {
      if (!integer(m.round, 0, 0x7fffffff) || m.round > this.round) throw new Error('Lobby round');
      if (m.round < this.round) return;
    }
    if (m.type === 'hello' && !this.slot && this.state === 'lobby') return;
    if (m.type === 'setup' && this.slot && this.state !== 'starting' && integer(m.revision, this.revision, 0x7fffffff) && validRules(m.rules) && DELAYS.includes(m.delay)) {
      this.setupReceived = true; this.revision = m.revision; this.rules = structuredClone(m.rules); this.delay = m.delay;
      this.localReady = this.remoteReady = false; this.state = 'lobby'; return;
    }
    if (m.type === 'fighter' && !this.slot && [0, 1].includes(m.value)) {
      if (!this.canConfigure) {
        if (this.running && this.game?.phase === 'fight') { this.pendingFighter = m.value; return; }
        throw new Error('Fighter state');
      }
      const rules = structuredClone(this.rules); rules.fighters[1] = m.value; this.setRules(rules); return;
    }
    if (m.type === 'ready' && integer(m.revision, 1, 0x7fffffff) && typeof m.value === 'boolean') {
      if (m.revision < this.revision) return;
      if (m.revision !== this.revision || this.state === 'starting') throw new Error('Ready revision');
      this.remoteReady = m.value; this.tryStart(); return;
    }
    if (m.type === 'start' && this.slot && this.canConfigure && this.localReady && this.remoteReady && m.revision === this.revision && m.round === this.round + 1) {
      this.init(m.round); this.send({ type: 'loaded', round: this.round }); return;
    }
    if (m.type === 'pause' && typeof m.value === 'boolean') { this.remotePaused = m.value; this.peerAwaySince = this.now(); return; }
    if (!integer(m.round, 1, 0x7fffffff)) throw new Error('Round');
    if (m.round < this.round) return; // Reliable queued traffic from the previous round is harmless.
    if (m.round !== this.round || !this.game) throw new Error('Future round');
    if (m.type === 'loaded' && !this.slot && this.state === 'starting') {
      this.send({ type: 'go', round: this.round }); this.begin();
    } else if (m.type === 'go' && this.slot && this.state === 'starting') this.begin();
    else if (m.type === 'input' && integer(m.tick, 0, 0xffffffff) && integer(m.buttons, 0, 1023)) this.buffer.accept({ tick: m.tick, slot: 1 - this.slot, buttons: m.buttons });
    else if (m.type === 'hash' && integer(m.tick, 0, 0xffffffff) && m.tick % 70 === 0 && typeof m.hash === 'string' && /^[0-9a-f]{1,8}$/.test(m.hash) && Math.abs(m.tick - this.game.tick) < 140) {
      this.pendingHashes.set(m.tick, m.hash); this.check(m.tick);
    } else throw new Error('Match state');
  }
  private begin() { if (this.failure) return; this.clearTimer(); this.running = true; this.state = 'playing'; this.lastProgress = this.now(); this.status(this.message); }
  private check(tick: number) {
    const a = this.hashes.get(tick), b = this.pendingHashes.get(tick);
    if (a && b) {
      if (a !== b) this.fail('경기 동기화가 일치하지 않아요. 새 방에서 다시 시작해 주세요.');
      else this.agreedTick = Math.max(this.agreedTick, tick);
      this.hashes.delete(tick); this.pendingHashes.delete(tick);
    }
    for (const map of [this.hashes, this.pendingHashes]) for (const k of map.keys()) if (k < this.game!.tick - 140) map.delete(k);
  }
  advance(buttons: number) {
    if (!this.running || !this.game || this.failure || this.localPaused || this.remotePaused || this.disconnectedAt !== null) return false;
    const target = this.game.tick + this.roundDelay;
    let submitted = false;
    if (target > this.sent) {
      if (!integer(buttons, 0, 1023)) { this.fail('입력 값이 올바르지 않아요.'); return false; }
      if (!this.send({ type: 'input', round: this.round, tick: target, buttons })) return false;
      this.buffer.accept({ tick: target, slot: this.slot, buttons }); this.sent = target; submitted = true;
    }
    const inputs = this.buffer.take();
    if (inputs) {
      this.game = step(this.game, inputs); this.lastProgress = this.now();
      if (this.game.tick % 70 === 0) {
        const tick = this.game.tick, hash = checksum(this.game);
        this.hashes.set(tick, hash); this.send({ type: 'hash', round: this.round, tick, hash }); this.check(tick);
      }
      if (this.game.phase === 'over' && this.pendingFighter !== null) {
        const rules = structuredClone(this.rules); rules.fighters[1] = this.pendingFighter;
        this.pendingFighter = null; this.setRules(rules);
      }
      this.tryStart();
    }
    return submitted;
  }
  pause(value: boolean) {
    if (this.failure) return;
    this.localPaused = value; this.lastProgress = this.now(); this.send({ type: 'pause', round: this.round, value });
  }
  private monitor() {
    if (this.failure || !this.connected) return;
    const now = this.now();
    // A paused or dropped opponent (another app) gets the reconnect grace instead of 20 s.
    const waiting = this.remotePaused || this.peerAway;
    const silence = waiting ? Math.max(RECONNECT_GRACE_MS, 20000) : 20000;
    if (!this.hidden && now - this.lastInbound > silence) { this.fail(waiting ? '상대가 돌아오지 않았어요. 새 방에서 다시 시작해 주세요.' : '상대 응답이 오래 없어요. 새 방에서 다시 연결해 주세요.'); return; }
    if (now - this.lastPing >= 2000) {
      this.lastPing = now;
      this.pings.set(++this.pingId, now); this.send({ type: 'ping', id: this.pingId });
      while (this.pings.size > 4) this.pings.delete(this.pings.keys().next().value!);
    }
    if (this.localPaused || this.remotePaused) this.lastProgress = now;
    if (this.running && !this.localPaused && !this.remotePaused && now - this.lastProgress > 20000) this.fail('상대 입력이 오래 도착하지 않아요. 새 방에서 다시 연결해 주세요.');
    if (this.disconnectedAt !== null) {
      const elapsed = now - this.disconnectedAt;
      if (elapsed > (waiting ? RECONNECT_GRACE_MS : 15000) && !this.hidden) this.fail('연결 복구에 실패했어요. 새 방에서 다시 연결해 주세요.');
      else if (elapsed > 2000 && !this.slot && !this.signalingLost && this.generation < 3 && !this.negotiating && !this.restartStarted) {
        // One restart per interruption; another interruption can use generation3.
        this.restartStarted = true;
        void this.offer(true).catch(() => this.fail('연결 복구에 실패했어요. 새 방에서 다시 연결해 주세요.'));
      }
    }
  }
  private dispose() {
    this.clearTimer(); if (this.monitorTimer !== null) clearInterval(this.monitorTimer); this.monitorTimer = null;
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer); this.reconnectTimer = null;
    for (const id of this.chatPending.keys()) this.finishChat(id, new Error('채팅 연결이 종료됐어요.'));
    this.onChat = null;
    this.request.abort(); this.channel?.close(); this.pc.close(); this.ws?.close();
    this.pings.clear(); this.pendingIce.length = 0;
  }
  private fail(message: string) {
    if (this.failure) return;
    this.failure = message; this.running = false; this.state = 'closed'; this.dispose(); this.status(message);
  }
  close() {
    if (this.failure) return;
    // Leaving on purpose: the room server ends the room at once instead of waiting.
    try { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'bye' })); } catch {}
    this.failure = '종료'; this.running = false; this.state = 'closed'; this.dispose();
  }
}
