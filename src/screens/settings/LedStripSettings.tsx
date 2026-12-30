import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native'
import { board } from '../../api/board'
import { useTheme } from '../../stores/useTheme'
import { toast } from '../../stores/useToast'
import { userMessage } from '../../lib/errors'
import { stopAndSettle, stopFirstWarning } from '../../lib/stopFirst'
import { useBoardAction } from '../../lib/useBoardAction'
import { useStatus } from '../../stores/useStatus'
import { Button, Card, Select } from '../../components/ui'
import { SettingsPage, useActiveBase } from './SettingsPage'
import { radius, spacing, font } from '../../theme'
import { tr } from '../../i18n'

// The wire orders worth offering: all 6 RGB ones, and the RGBW ones with W last
// (where every common RGBW strip puts it). The firmware accepts all 30 —
// W in any slot — so a value set elsewhere is still listed as-is below.
const ORDERS = ['GRB', 'RGB', 'BRG', 'RBG', 'GBR', 'BGR', 'GRBW', 'RGBW', 'BRGW', 'RBGW', 'GBRW', 'BGRW']
const ORDER_NOTE: Record<string, string> = {
  get GRB() { return tr('GRB · most strips (WS2812B)') },
  GRBW: 'GRBW · SK6812 RGBW',
}
const orderLabel = (o: string) => ORDER_NOTE[o] ?? (o.length === 4 ? tr('{order} · RGBW strip', { order: o }) : o)

/** The data pin $LED/Pin offers (firmware ≥ v0.3.3): -1 = config.yaml's data_pin,
 * `active` = the GPIO driving the strip since boot, `choices` = what the board accepts. */
interface PinInfo { pin: number; config: number; active: number; choices: number[] }

/** The physical strip, set once per table: how many LEDs, which GPIO its data
 * wire is on, and the order its chips expect red, green and blue (+ white) on the wire. Moved here from the
 * LEDs tab, which is about what the strip shows, not what it is. */
export function LedStripSettings(): React.JSX.Element {
  const base = useActiveBase()
  return (
    <SettingsPage title={tr('LED strip')} table gated>
      {base ? <StripCard base={base} /> : null}
    </SettingsPage>
  )
}

function StripCard({ base }: { base: string }): React.JSX.Element {
  const colors = useTheme((s) => s.colors)
  // Text while editing; the ref is the board's value, so blurring an untouched
  // field writes nothing.
  const [count, setCount] = useState('')
  const savedCountRef = useRef(0)
  // $LED/Order is newer than $LED/Count: firmware without it gets no picker.
  const [order, setOrder] = useState<string | null>(null)
  // $LED/Pin is newer still (v0.3.3).
  const [pin, setPin] = useState<PinInfo | null>(null)
  const { act } = useBoardAction()

  const load = useCallback(async () => {
    try {
      const s = await board.settings(base)
      if (s['LED/Count'] != null) {
        savedCountRef.current = Number(s['LED/Count'])
        setCount(s['LED/Count'])
      }
      setOrder(s['LED/Order'] ? s['LED/Order'].toUpperCase() : null)
      setPin(s['LED/Pin'] != null && s['LED/Pins'] != null ? {
        pin: Number(s['LED/Pin']),
        config: Number(s['LED/PinConfig']),
        active: Number(s['LED/PinActive']),
        choices: s['LED/Pins'].split(',').filter(Boolean).map(Number),
      } : null)
    } catch {
      // keep whatever we had
    }
  }, [base])
  useEffect(() => {
    load()
  }, [load])
  // Re-read after the table restarts (uptime going backwards), so a pin change
  // stops showing as pending once it applies.
  const uptime = useStatus((s) => s.status?.uptime)
  const lastUptime = useRef(uptime)
  useEffect(() => {
    if (uptime != null && lastUptime.current != null && uptime < lastUptime.current) load()
    lastUptime.current = uptime
  }, [uptime, load])

  // Settings, not live keys: the board refuses them while drawing, so on any
  // failure reload to show what it really has.
  const commitCount = () => {
    const n = Math.max(1, Math.min(400, Math.round(Number(count) || 1)))
    setCount(String(n))
    if (n === savedCountRef.current) return
    board.setLedCount(base, n)
      .then(() => { savedCountRef.current = n })
      .catch((e) => {
        toast.error(userMessage(e, 'change the LED count'))
        load()
      })
  }
  const changeOrder = (next: string) => {
    setOrder(next)
    board.setLedOrder(base, next).catch((e) => {
      toast.error(userMessage(e, 'change the color order'))
      load()
    })
  }

  const changePin = (value: string) => {
    if (!pin) return
    const next = Number(value)
    setPin({ ...pin, pin: next })
    board.setLedPin(base, next).catch((e) => {
      toast.error(userMessage(e, 'change the data pin'))
      load()
    })
  }
  const restart = () =>
    Alert.alert(tr('Restart table?'), tr('{status}The strip moves to its new pin as the table starts. It takes about 30 seconds to rejoin Wi-Fi.', { status: stopFirstWarning(useStatus.getState().status) }), [
      { text: tr('Cancel'), style: 'cancel' },
      {
        text: tr('Restart'),
        style: 'destructive',
        onPress: () => act(async () => { await stopAndSettle(base); await board.reboot(base) }, tr('Restarting…'), 'restart the table'),
      },
    ])

  // The config's pin is "Default" (-1), whether it was picked as -1 or by number.
  const pinValue = pin ? (pin.pin < 0 || pin.pin === pin.config ? '-1' : String(pin.pin)) : '-1'
  const pinOptions = pin ? [
    { value: '-1', label: tr('GPIO {config} · default', { config: pin.config }) },
    ...pin.choices.filter((g) => g !== pin.config).map((g) => ({ value: String(g), label: `GPIO ${g}` })),
  ] : []
  const pinWanted = pin ? (pinValue === '-1' ? pin.config : pin.pin) : 0
  const pinPending = pin != null && pinWanted !== pin.active

  const options = (order && !ORDERS.includes(order) ? [...ORDERS, order] : ORDERS).map((o) => ({ value: o, label: orderLabel(o) }))

  return (
    <Card>
      <Text style={[styles.label, { color: colors.foreground }]}>{tr('Number of LEDs')}</Text>
      {/* onBlur, not onEndEditing: react-native-web (desktop) never fires onEndEditing. */}
      <TextInput
        value={count}
        onChangeText={(t) => setCount(t.replace(/[^0-9]/g, ''))}
        onBlur={commitCount}
        keyboardType="number-pad"
        accessibilityLabel={tr('Number of LEDs')}
        style={[styles.numInput, { color: colors.foreground, backgroundColor: colors.inputBackground, borderColor: colors.border }]}
      />
      <Text style={[styles.hint, { color: colors.mutedForeground }]}>{tr('How many LEDs your strip has (1–400).')}</Text>

      {pin ? (
        <>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <Text style={[styles.label, { color: colors.foreground }]}>{tr('Data pin')}</Text>
          <Select value={pinValue} options={pinOptions} onChange={changePin} />
          <Text style={[styles.hint, { color: colors.mutedForeground }]}>
            {pinPending
              ? tr('The strip is on GPIO {active} until the table restarts.', { active: pin.active })
              : tr('The pin the strip’s data wire is on. Leave it on the default unless you wired the strip to another pin. The list shows only pins that are free on this board.')}
          </Text>
          {pinPending ? (
            <View style={styles.restart}>
              <Button title={tr('Restart table')} variant="secondary" onPress={restart} />
            </View>
          ) : null}
        </>
      ) : null}

      {order ? (
        <>
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <Text style={[styles.label, { color: colors.foreground }]}>{tr('Color order')}</Text>
          <Select value={order} options={options} onChange={changeOrder} />
          <Text style={[styles.hint, { color: colors.mutedForeground }]}>
            {tr('If colors look wrong (red shows as green, say), try another order. Pick an RGBW order only for a strip with a white LED in each chip.')}
          </Text>
        </>
      ) : null}
    </Card>
  )
}

const styles = StyleSheet.create({
  label: { fontSize: font.size.sm, fontWeight: font.weight.medium, marginBottom: spacing.sm },
  hint: { fontSize: font.size.sm, marginTop: spacing.sm },
  restart: { marginTop: spacing.md, alignSelf: 'flex-start' },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: spacing.lg },
  numInput: { borderRadius: radius.md, borderWidth: 1, paddingHorizontal: spacing.md, minHeight: 40, width: 90, textAlign: 'center', fontSize: font.size.md },
})
