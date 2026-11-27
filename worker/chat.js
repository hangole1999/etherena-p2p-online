
// Only the authenticated room socket supplies an author. Never persist chat text.
export function chatText(value) {
  if (typeof value !== 'string' || value.length > 240) return null;
  const text = value.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').trim();
  if (!text || /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text)) return null;
  const display = text;
  // Keep the transmitted message within the wire limit.
  return display.length <= 240 ? display : null;
}

export function relayChat(ctx, ws, packet, now = Date.now()) {
  const a = ws.deserializeAttachment();
  if (!['arena-v3', 'arena-v4'].includes(a.wire)) { ws.close(1008, 'Packet rejected'); return; }
  const id = packet.id;
  if (!Number.isSafeInteger(id) || id < 1 || id > 0x7fffffff || Object.keys(packet).some(k => !['type', 'id', 'text'].includes(k))) {
    ws.send(JSON.stringify({ type: 'chat-error', id: Number.isSafeInteger(id) ? id : 0, reason: 'invalid' })); return;
  }
  if (id <= (a.chatId || 0)) return;
  a.chatId = id;
  const elapsed = Math.max(0, now - (a.chatAt ?? now));
  const credit = Math.min(4, (a.chatCredit ?? 4) + elapsed / 2000);
  a.chatAt = now; a.chatCredit = Math.max(0, credit - 1);
  ws.serializeAttachment(a);
  let reason = credit < 1 ? 'rate' : null;
  const text = chatText(packet.text);
  if (!reason && text === null) reason = 'invalid';
  const peer = ctx.getWebSockets(a.role === 'host' ? 'guest' : 'host');
  if (!reason && !peer.length) reason = 'unavailable';
  if (reason) { ws.send(JSON.stringify({ type: 'chat-error', id, reason })); return; }
  const message = JSON.stringify({ type: 'chat', id, slot: a.role === 'host' ? 0 : 1, text, at: now });
  // Deliver to the peer first; echo means the server accepted and relayed it.
  try { for (const socket of peer) socket.send(message); ws.send(message); }
  catch { try { ws.send(JSON.stringify({ type: 'chat-error', id, reason: 'unavailable' })); } catch {} }
}
