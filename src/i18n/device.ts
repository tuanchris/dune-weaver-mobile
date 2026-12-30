import { getLocales } from 'expo-localization'

/** The phone's languages, preferred first (its per-app language leads the list). */
export const deviceLanguages = (): readonly string[] => getLocales().map((l) => l.languageTag)
