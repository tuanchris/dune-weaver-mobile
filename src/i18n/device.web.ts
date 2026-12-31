// Desktop resolves this source against its own node_modules, which has no expo-localization.
export const deviceLanguages = (): readonly string[] => (typeof navigator === 'undefined' ? [] : navigator.languages)
