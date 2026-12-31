// The app's text in the phone's language. The ENGLISH TEXT IS THE KEY: code says
// tr('Clear sand'), and de.json / fr.json map that to a translation. English is
// the source of truth, so an edited English string has no translation until one
// is written, and shows in English meanwhile (never a stale translation).
//
// `npm run i18n` lists every string in the code into en.json (the file to
// translate from) and fails on a missing, unused or malformed translation.
//
// Never translate what the table or the disk reads: commands, file and playlist
// names, status words from the firmware, log lines.
import { create } from 'zustand'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { deviceLanguages } from './device'
import de from './de.json'
import fr from './fr.json'

export type Lang = 'en' | 'de' | 'fr'
/** 'system' follows the phone (including iOS/Android's per-app language). */
export type LangPref = Lang | 'system'
export const LANGUAGES: { value: Lang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'de', label: 'Deutsch' },
  { value: 'fr', label: 'Français' },
]

type Params = Record<string, string | number | null | undefined>
/** A plural entry is [one, other]; everything else is one string. */
type Catalog = Record<string, string | string[]>
const CATALOGS: Record<Exclude<Lang, 'en'>, Catalog> = { de, fr }

const KEY = 'dw_lang_v1'
const isPref = (v: unknown): v is LangPref => v === 'system' || LANGUAGES.some((l) => l.value === v)

/** The first of the phone's languages the app has, else English. */
function fromDevice(): Lang {
  for (const code of deviceLanguages()) {
    const hit = LANGUAGES.find((l) => l.value === code.toLowerCase().split(/[-_]/)[0])
    if (hit) return hit.value
  }
  return 'en'
}

interface LangStore {
  pref: LangPref
  lang: Lang
  hydrated: boolean
  hydrate: () => Promise<void>
  setPref: (pref: LangPref) => void
  /** Android can change the phone's language while the app runs. */
  followDevice: () => void
}

export const useLang = create<LangStore>((set, get) => ({
  pref: 'system',
  lang: fromDevice(),
  hydrated: false,
  hydrate: async () => {
    const saved = await AsyncStorage.getItem(KEY).catch(() => null)
    const pref = isPref(saved) ? saved : 'system'
    set({ pref, lang: pref === 'system' ? fromDevice() : pref, hydrated: true })
  },
  setPref: (pref) => {
    set({ pref, lang: pref === 'system' ? fromDevice() : pref })
    AsyncStorage.setItem(KEY, pref).catch(() => {})
  },
  followDevice: () => {
    if (get().pref !== 'system') return
    const lang = fromDevice()
    if (lang !== get().lang) set({ lang })
  },
}))

/** Fill {name} from `params` without translating (log lines). */
export const fill = (s: string, params?: Params) =>
  params ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : s

const lookup = (key: string): string | string[] | undefined => {
  const lang = useLang.getState().lang
  return lang === 'en' ? undefined : CATALOGS[lang][key]
}

/** `text` in the app's language, with {name} filled from `params`. When one English
 * word needs two translations, a note after `||` tells them apart: tr('Clear||the sand'). */
export function tr(text: string, params?: Params): string {
  const hit = lookup(text)
  return fill(typeof hit === 'string' ? hit : text.split('||')[0], params)
}

/** A counted text: `one` for one, `other` (the key) for the rest; {n} is the count. */
export function trn(n: number, one: string, other: string, params?: Params): string {
  const all = { n, ...params }
  // French counts 0 and 1 as singular; English and German only 1.
  const single = useLang.getState().lang === 'fr' ? Math.abs(n) < 2 : n === 1
  const hit = lookup(other)
  if (Array.isArray(hit)) return fill(hit[single ? 0 : 1], all)
  return fill(n === 1 ? one : other, all)
}

/** "Language", with the English word beside it so nobody gets stuck in a language they can't read. */
export function languageLabel(): string {
  const own = tr('Language')
  return own === 'Language' || own === 'Langue' ? own : `${own} (Language)`
}

/** A label put mid-sentence. German nouns keep their capital, so only its first letter
 * changes there, and only when the label isn't a noun. */
export function midSentence(label: string, noun = false): string {
  if (useLang.getState().lang !== 'de') return label.toLowerCase()
  return noun ? label : label.charAt(0).toLowerCase() + label.slice(1)
}

/** For toLocale*String: undefined (the phone's own format) unless a language was picked. */
export function dateLocale(): string | undefined {
  const { pref } = useLang.getState()
  return pref === 'system' ? undefined : pref
}
