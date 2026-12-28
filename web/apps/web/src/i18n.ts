/** Texts of the app: the strings.xml files of res/values and its translations converted by tools/web/strings_to_json.py, plus the web version's own. */
import en from './i18n/en.json';
import own from './i18n/web.json';

export const LANGUAGES = { en: 'English', ja: '日本語', ru: 'Русский', zh: '中文' } as const;
export type Language = keyof typeof LANGUAGES;
type Texts = Record<string, string>;

const KEY = 'lola.language';
const load: Record<Exclude<Language, 'en'>, () => Promise<{ default: Texts }>> = {
  ja: () => import('./i18n/ja.json'), ru: () => import('./i18n/ru.json'), zh: () => import('./i18n/zh.json'),
};
let texts: Texts = {};
let current: Language = 'en';

export async function initLanguage(): Promise<void> {
  const saved = localStorage.getItem(KEY) ?? navigator.language.slice(0, 2);
  current = saved in LANGUAGES ? saved as Language : 'en';
  texts = { ...(current === 'en' ? {} : (await load[current]()).default), ...(own as Record<Language, Texts>)[current] };
  document.documentElement.lang = current;
}
export const language = () => current;
export function setLanguage(l: Language): void { localStorage.setItem(KEY, l); location.reload(); }

export type TextKey = keyof typeof en | keyof typeof own.en;
export function t(key: TextKey, ...args: (string | number)[]): string {
  const text = texts[key] ?? (en as Texts)[key] ?? (own.en as Texts)[key] ?? key;
  if (text.startsWith('{0, plural')) { // the <plurals> of Android
    const forms = Object.fromEntries([...text.matchAll(/(\w+) \{([^{}]*)\}/g)].map((m) => [m[1]!, m[2]!]));
    return (forms[new Intl.PluralRules(current).select(Number(args[0]))] ?? forms.other ?? '').replaceAll('#', String(args[0]));
  }
  return text.replace(/\{(\d)\}/g, (m, i: string) => String(args[Number(i)] ?? m));
}
