import { playerName } from './player-identity.ts';
import { setIdentityLabel } from './identity-label.ts';
import type { Online, ChatMessage } from './net.ts';
import { setInterfaceText } from './interface-text.ts';

/** Room-scoped, memory-only conversation; no HTML, links or shared-card data. */
export function mountChat(returnToGame: () => void) {
  const root = document.getElementById('room-chat')!;
  const toggle = document.getElementById('chat-toggle') as HTMLButtonElement;
  const feed = document.getElementById('chat-feed')!;
  const announcement = document.getElementById('chat-announcement')!;
  announcement.setAttribute('translate', 'no');
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const content = document.getElementById('chat-content')!;
  const log = document.getElementById('chat-log')!;
  const empty = document.getElementById('chat-empty')!;
  const latest = document.getElementById('chat-latest') as HTMLButtonElement;
  const input = document.getElementById('chat-input') as HTMLTextAreaElement;
  const send = document.getElementById('chat-send') as HTMLButtonElement;
  const state = document.getElementById('chat-state')!;
  const error = document.getElementById('chat-error')!;
  const count = document.getElementById('chat-count')!;
  let session: Online | null = null, busy = false, unread = 0, composing = false, opened = false;
  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 32;
  function labels() {
    toggle.textContent = opened ? '채팅 닫기' : `채팅${unread ? ' (' + unread + ')' : ''}`;
    root.classList.toggle('chat-open', opened);
    toggle.setAttribute('aria-expanded', String(opened));
    content.hidden = !opened;
    latest.hidden = !opened || !unread;
    latest.textContent = `새 메시지 ${unread}개 · 아래로`;
  }
  function bottom() { log.scrollTop = log.scrollHeight; unread = 0; labels(); }
  function update() {
    root.hidden = !session;
    toggle.hidden = !session;
    const available = !!session?.chatAvailable;
    send.disabled = !available || busy || !input.value.trim();
    const sendLabel = busy ? '전송 중' : '보내기';
    setInterfaceText(send, sendLabel);
    const length = `${input.value.length}/240`; if (count.textContent !== length) count.textContent = length;
    const text = !session ? '' : session.failure ? '연결 종료 · 대화 기록은 방을 나가면 지워집니다.' : session.signalingLost ? '채팅 연결이 끊겼습니다.' : available ? `P${session.slot + 1} · 연결됨` : '상대와 연결되면 보낼 수 있습니다.';
    state.dataset.warning = String(!!session?.failure || !!session?.signalingLost);
    setInterfaceText(state, text);
  }
  function append(message: ChatMessage) {
    const own = message.slot === session?.slot;
    const follow = opened && (own || nearBottom());
    const recent = document.createElement('div');
    const name = document.createElement('strong'); name.setAttribute('translate', 'no'); name.textContent = playerName(`P${message.slot+1}`,message.slot);
    const body = document.createElement('span'); body.setAttribute('translate', 'no'); body.textContent = message.text;
    recent.append(name, body); feed.append(recent);
    while (feed.children.length > 3) feed.firstElementChild!.remove();
    const timer = setTimeout(() => { recent.remove(); timers.delete(timer); }, 8000); timers.add(timer);
    if (!opened && !own) announcement.textContent = `${playerName('P'+(message.slot+1),message.slot)}: ${message.text}`;
    empty.hidden = true;
    const row = document.createElement('div'); row.className = 'chat-message';
    const meta = document.createElement('div'); meta.className = 'chat-meta';
    const author = document.createElement('strong'); setIdentityLabel(author, playerName('P'+(message.slot+1),message.slot), message.slot === session?.slot ? ' · 나' : '');
    const time = document.createElement('time'); time.dateTime = new Date(message.at).toISOString();
    time.textContent = new Date(message.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
    meta.append(author, time);
    const text = document.createElement('p'); text.setAttribute('translate', 'no'); text.textContent = message.text;
    row.append(meta, text); log.append(row);
    while (log.children.length > 100) log.firstElementChild!.remove();
    if (follow) bottom(); else if (!own) { unread++; labels(); }
  }
  function close() { opened = false; labels(); returnToGame(); }
  document.getElementById('chat-close')!.onclick = close;
  toggle.onclick = () => { if (opened) close(); else { opened = true; labels(); bottom(); input.focus({ preventScroll: true }); } };
  latest.onclick = bottom;
  log.addEventListener('scroll', () => { if (nearBottom() && unread) { unread = 0; labels(); } });
  input.addEventListener('compositionstart', () => composing = true);
  input.addEventListener('compositionend', () => composing = false);
  input.addEventListener('input', () => { error.textContent = ''; update(); });
  input.addEventListener('keydown', e => {
    if (composing || e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!send.disabled) send.click(); }
  });
  document.getElementById('chat-form')!.addEventListener('submit', async e => {
    e.preventDefault();
    if (!session || busy || composing || !input.value.trim()) return;
    const current = session, draft = input.value;
    busy = true; error.textContent = ''; update();
    try {
      await current.sendChat(draft);
      if (session === current && input.value === draft) { input.value = ''; close(); }
    } catch (e) {
      if (session === current) error.textContent = e instanceof Error ? e.message : '전송하지 못했어요.';
    } finally { if (session === current) { busy = false; update(); } }
  });
  return {
    bind(next: Online | null) {
      if (session) session.onChat = null;
      session = next; busy = false; unread = 0; opened = false; composing = false;
      for (const timer of timers) clearTimeout(timer); timers.clear(); feed.replaceChildren(); announcement.textContent = '';
      log.replaceChildren(); input.value = ''; error.textContent = ''; empty.hidden = false;
      if (next) next.onChat = append;
      labels(); update();
    },
    update,
    focus() {
      if (!session || root.hidden) return false;
      opened = true; labels(); bottom(); input.focus({ preventScroll: true }); return true;
    }
  };
}
