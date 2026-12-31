import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { Card } from '../../components/ui'
import { SettingsPage } from './SettingsPage'
import { useTheme } from '../../stores/useTheme'
import { LANGUAGES, languageLabel, tr, useLang, type LangPref } from '../../i18n'
import { spacing, font } from '../../theme'

/** The app's language: the phone's (the default), or one picked here. App.tsx
 * redraws everything when it changes, and stays on this page. */
export function LanguageSettings(): React.JSX.Element {
  const colors = useTheme((s) => s.colors)
  const pref = useLang((s) => s.pref)
  const setPref = useLang((s) => s.setPref)
  // Each language under its own name, whatever the app is in now.
  const options: { value: LangPref; label: string }[] = [{ value: 'system', label: tr('Same as this phone') }, ...LANGUAGES]
  // languageLabel()'s text, listed here because the scan skips src/i18n:
  // i18n: 'Language'
  return (
    <SettingsPage title={languageLabel()}>
      <Card>
        {options.map((o, i) => {
          const on = o.value === pref
          return (
            <Pressable
              key={o.value}
              onPress={() => setPref(o.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={({ pressed }) => [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[styles.label, { color: colors.foreground }]}>{o.label}</Text>
              <View style={styles.check}>{on ? <MaterialIcons name="check" size={22} color={colors.primary} /> : null}</View>
            </Pressable>
          )
        })}
      </Card>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        {tr('Pattern names, LED effect names and release notes stay in English.')}
      </Text>
    </SettingsPage>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  label: { flex: 1, fontSize: font.size.md },
  check: { width: 24, alignItems: 'center' },
  note: { fontSize: font.size.sm, paddingHorizontal: spacing.sm },
})
