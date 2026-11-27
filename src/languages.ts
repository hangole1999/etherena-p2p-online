export const LANGUAGES = {
  ko: '한국어', en: 'English', ja: '日本語', 'zh-Hans': '简体中文',
  'zh-Hant': '繁體中文', es: 'Español', fr: 'Français', de: 'Deutsch', 'pt-BR': 'Português (Brasil)',
  ru: 'Русский', uz: 'O‘zbekcha', hi: 'हिन्दी', id: 'Bahasa Indonesia', vi: 'Tiếng Việt', it: 'Italiano', tr: 'Türkçe',
} as const;
export type Lang = keyof typeof LANGUAGES;
export function matchLanguage(value: unknown): Lang | null {
  if (typeof value !== 'string') return null;
  try {
    const tag = new Intl.Locale(value.replaceAll('_', '-'));
    if (tag.language === 'zh') return tag.script === 'Hant' || (!tag.script && ['TW','HK','MO'].includes(tag.region ?? '')) ? 'zh-Hant' : 'zh-Hans';
    if (tag.language === 'yue') return 'zh-Hant';
    if (tag.language === 'pt') return 'pt-BR';
    return Object.hasOwn(LANGUAGES, tag.language) ? tag.language as Lang : null;
  } catch { return null; }
}
/** A saved manual choice wins. URL hints never become stored preferences. */
export function resolveLanguage(saved: unknown, tags: readonly string[], search = ''): Lang {
  if (typeof saved === 'string' && Object.hasOwn(LANGUAGES, saved)) return saved as Lang;
  const hints = new URLSearchParams(search).getAll('lang');
  const hint = hints.length === 1 ? matchLanguage(hints[0]) : null;
  if (hint) return hint;
  for (const tag of tags) { const match = matchLanguage(tag); if (match) return match; }
  return 'en';
}
