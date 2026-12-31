// A notification on/off row (lib/notify.ts), laid out like the hub's
// "Download new patterns" row. Hidden where notifications don't exist (desktop).
import React, { useState } from 'react'
import { Alert, Linking, StyleSheet, Text, View } from 'react-native'
import { NOTIFY_SUPPORTED, explainRestricted, setNotify, testNotify, type NotifyKind } from '../lib/notify'
import { usePrefs } from '../stores/usePrefs'
import { useTheme } from '../stores/useTheme'
import { toast } from '../stores/useToast'
import { userMessage } from '../lib/errors'
import { Button, Toggle } from './ui'
import { font, spacing } from '../theme'
import { tr } from '../i18n'

interface NotifyToggleProps {
  kind: NotifyKind
  title: string
  detail: string
}

export function NotifyToggle({ kind, title, detail }: NotifyToggleProps): React.JSX.Element | null {
  const colors = useTheme((s) => s.colors)
  const on = usePrefs((s) => (kind === 'hub' ? s.notifyHub : s.notifyFw))
  const [busy, setBusy] = useState(false)
  if (!NOTIFY_SUPPORTED) return null

  const flip = (next: boolean): void => {
    setBusy(true)
    setNotify(kind, next)
      .then((result) => {
        if (result === 'ok') return
        if (result === 'restricted') return explainRestricted()
        Alert.alert(tr('Notifications are off'), tr('Allow notifications for Dune Weaver in the Settings app, then switch this on again.'), [
          { text: tr('Not now'), style: 'cancel' },
          { text: tr('Open Settings'), onPress: () => void Linking.openSettings() },
        ])
      })
      .catch((e: unknown) => toast.error(userMessage(e, kind === 'hub' ? 'reach the Pattern Hub' : 'turn on notifications')))
      .finally(() => setBusy(false))
  }

  return (
    <View style={styles.row}>
      <View style={{ flex: 1, paddingRight: spacing.md }}>
        <Text style={{ color: colors.foreground, fontWeight: font.weight.medium }}>{title}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm }}>{detail}</Text>
      </View>
      <Toggle value={on} onValueChange={flip} disabled={busy} />
      {__DEV__ ? (
        <Button
          title={tr('Test')}
          variant="secondary"
          onPress={() =>
            void testNotify(kind)
              .then((posted) => posted || toast.info(tr('Nothing to notify about')))
              .catch((e: unknown) => toast.error(String(e)))
          }
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 },
})
