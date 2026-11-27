/**
 * Korean-source UI translation at the DOM boundary.
 *
 * The game writes its interface in Korean. In English mode this module rewrites
 * every Korean text node and label attribute it has a translation for, now and
 * whenever the page changes. Player-made text (names, chat) is never touched:
 * mark those containers with `translate="no"` or `data-no-i18n`.
 */
import {resolveLanguage,type Lang} from './languages.ts';
export type {Lang} from './languages.ts';
type Pattern = readonly [RegExp, string | ((...groups: string[]) => string)];

const HANGUL = /[가-힣]/;
const ATTRS = ["aria-label", "title", "placeholder", "alt", "aria-description", "data-tooltip"] as const;
const SKIP = "script,style,textarea,[translate=no],[data-no-i18n],[contenteditable=true]";
/** Labels on form fields are still interface text; only opted-out regions keep their attributes. */
const SKIP_ATTRS = "[translate=no],[data-no-i18n]";

/** First browser language decides: Korean only for Korean browsers, English for everyone else. */
export function detectLang(saved:unknown,tags:readonly string[],search=''):Lang{return resolveLanguage(saved,tags,search);}

export function createTranslator(exact: Readonly<Record<string, string>>, patterns: readonly Pattern[] = [], localizeOutput=(s:string)=>s, locale:Lang="en") {
  const table = new Map(Object.entries(exact).map(([k, v]) => [norm(k), v]));
  function tr(text: string): string {
    const key = norm(text);
    const hit = table.get(key);
    if (hit !== undefined) return keepSpace(text, hit);
    for (const [re, out] of patterns) {
      const m = re.exec(key);
      if (!m) continue;
      const value = typeof out === "string" ? key.replace(re, out) : out(...m.slice(1));
      // A pattern's captured parts may themselves be known phrases.
      return keepSpace(text, localizeOutput(value).replace(/\{\{(.+?)\}\}/g, (_, inner: string) => tr(inner)));
    }
    // A leading separator ("· 카드 뽑기") belongs to the layout, not the phrase.
    const lead = /^([·/] )(.+)$/.exec(key);
    if (lead) {
      const rest = tr(lead[2]!);
      if (rest !== lead[2]) return keepSpace(text, lead[1] + rest);
    }
    // Status lines join known phrases with " · " or " / ": translate each part.
    const parts = key.split(/( · | \/ )/);
    if (parts.length > 1) {
      const next = parts.map((part, i) => (i % 2 ? part : tr(part))).join("");
      if (next !== key) return keepSpace(text, next);
    }
    return text;
  }
  function translateNode(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (!parent || parent.closest(SKIP)) return;
      const text = node.nodeValue ?? "";
      const next = tr(text);
      if (next !== text) node.nodeValue = next;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    if (el.closest(SKIP_ATTRS)) return;
    translateAttributes(el);
    if (el.closest(SKIP)) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        n.nodeType !== Node.ELEMENT_NODE
          ? NodeFilter.FILTER_ACCEPT
          : (n as Element).matches(SKIP_ATTRS)
            ? NodeFilter.FILTER_REJECT
            : (n as Element).matches(SKIP)
              ? (translateAttributes(n as Element), NodeFilter.FILTER_REJECT)
              : NodeFilter.FILTER_ACCEPT,
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) {
        const text = n.nodeValue ?? "";
        {
          const next = tr(text);
          if (next !== text) n.nodeValue = next;
        }
      } else translateAttributes(n as Element);
    }
  }
  function translateAttributes(el: Element) {
    for (const name of ATTRS) {
      const value = el.getAttribute(name);
      if (value) {
        const next = tr(value);
        if (next !== value) el.setAttribute(name, next);
      }
    }
    if (el instanceof HTMLInputElement && (el.type === "button" || el.type === "submit"))
      el.value = tr(el.value);
  }
  /** Translate the page now and keep translating whatever the game adds later. */
  function start(root: Element = document.documentElement) {
    document.documentElement.lang = locale;
    const translateTitle = () => {
      const current = document.title;
      const next = tr(current);
      if (next !== current) document.title = next;
    };
    translateTitle();
    translateNode(root);
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === "characterData") translateNode(r.target);
        else if (r.type === "attributes") {
          if (r.target.nodeType === Node.ELEMENT_NODE && !(r.target as Element).closest(SKIP_ATTRS))
            translateAttributes(r.target as Element);
        } else r.addedNodes.forEach(translateNode);
      }
      translateTitle();
    }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS, "value"] });
  }
  return { tr, start };
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
function keepSpace(original: string, value: string) {
  const lead = /^\s*/.exec(original)?.[0] ?? "", tail = /\s*$/.exec(original)?.[0] ?? "";
  return lead + value + tail;
}
