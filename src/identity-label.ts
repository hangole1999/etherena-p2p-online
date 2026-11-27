import { tr } from './i18n.ts';

/** The name is user data; only the fixed interface suffix may be translated. */
export function setIdentityLabel(host: Element, name: string, suffix = '') {
  const label = tr(suffix);
  if (host.childNodes.length === 2 && host.firstElementChild?.getAttribute('translate') === 'no'
    && host.firstElementChild.textContent === name && host.lastChild?.nodeValue === label) return;
  const raw = document.createElement('span');
  raw.setAttribute('translate', 'no');
  raw.textContent = name;
  host.replaceChildren(raw, document.createTextNode(label));
}
