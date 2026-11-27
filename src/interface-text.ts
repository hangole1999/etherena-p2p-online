import { tr } from './i18n.ts';

/** Compare the displayed language before writing polled interface labels. Never use for player text. */
export function setInterfaceText(host: Node, source: string) {
  const text = tr(source);
  if (host.textContent !== text) host.textContent = text;
}
