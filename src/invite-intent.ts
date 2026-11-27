/** Invite navigation must not wait for optional accounts or the original game data. */
const prepared = new WeakMap<Document, string>();
export function inviteCode(href: string): string | null {
  try {
    const code = new URL(href).searchParams.get('room');
    return code && /^[A-Z2-9]{8}$/.test(code) ? code : null;
  } catch { return null; }
}
export function prepareInviteIntent(doc: Document, href: string): string | null {
  const code = inviteCode(href);
  if (!code || prepared.has(doc)) return code;
  const input = doc.getElementById('code') as HTMLInputElement | null;
  const tabs = [...doc.querySelectorAll<HTMLButtonElement>('.setup-tabs [role="tab"]')];
  if (!input || !tabs.length) return null;
  for (const tab of tabs) {
    const selected = tab.dataset.panel === 'online';
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    const panel = doc.getElementById(tab.getAttribute('aria-controls')!);
    if (panel) panel.hidden = !selected;
  }
  input.value = code;
  doc.getElementById('host')?.classList.remove('primary');
  doc.querySelector('#join-form button[type="submit"]')?.classList.add('primary');
  const status = doc.getElementById('connection');
  if (status) status.textContent = '경기장을 불러오는 중이에요. 잠시 뒤 초대 코드로 참가하세요.';
  prepared.set(doc, code);
  return code;
}
export function completeInviteIntent(doc: Document, href: string): void {
  if (!prepared.has(doc) && !prepareInviteIntent(doc, href)) return;
  const status = doc.getElementById('connection');
  if (status) status.textContent = '초대 코드를 확인하고 참가를 누르세요.';
  // Do not replace an edited code or a tab the visitor selected while loading.
}
export function failInviteLoading(doc: Document): void {
  if (!prepared.has(doc)) return;
  const status = doc.getElementById('connection');
  if (status) status.textContent = '경기장을 불러오지 못했어요. 새로고침한 뒤 다시 참가해 주세요.';
}
