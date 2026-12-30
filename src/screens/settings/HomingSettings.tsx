import React, { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { board, type AxisHomingConfig, type HomingConfig } from '../../api/board'
import { isSettingsLocked } from '../../api/status'
import { useStatus } from '../../stores/useStatus'
import { useTheme } from '../../stores/useTheme'
import { toast } from '../../stores/useToast'
import { Button, Card, CardTitle, Segmented, Toggle } from '../../components/ui'
import { AlignOrientation } from '../../components/AlignOrientation'
import { useIsRect } from '../../components/RectTable'
import { SettingsPage, useActiveBase } from './SettingsPage'
import { radius, spacing, font } from '../../theme'
import { tr } from '../../i18n'

// Homing modes the firmware exposes via $Sand/HomingMode (mirrors dw).
const HOMING_MODES: { mode: 'crash' | 'sensor'; label: string; desc: string }[] = [
  { mode: 'crash', get label() { return tr('Crash homing') }, get desc() { return tr('Y axis moves until a physical stop, then theta and rho are set to 0.') } },
  { mode: 'sensor', get label() { return tr('Sensor homing') }, get desc() { return tr('Homes both X and Y axes using sensors.') } },
]

interface AxisDraft {
  mposMm: string
  pulloffMm: string
  positiveDirection: boolean
}

interface HomingDraft {
  x: AxisDraft
  y: AxisDraft
}

function toDraft(c: HomingConfig): HomingDraft {
  const axis = (a: AxisHomingConfig): AxisDraft => ({
    mposMm: String(a.mposMm),
    pulloffMm: String(a.pulloffMm),
    positiveDirection: a.positiveDirection,
  })
  return { x: axis(c.x), y: axis(c.y) }
}

function parseDraft(d: HomingDraft): HomingConfig | null {
  const parseAxis = (a: AxisDraft): AxisHomingConfig | null => {
    const mposMm = parseFloat(a.mposMm)
    const pulloffMm = parseFloat(a.pulloffMm)
    if (!Number.isFinite(mposMm) || !Number.isFinite(pulloffMm)) return null
    return {
      mposMm: Number(mposMm.toFixed(4)),
      pulloffMm: Math.max(0.1, Number(pulloffMm.toFixed(4))),
      positiveDirection: a.positiveDirection,
    }
  }
  const x = parseAxis(d.x)
  const y = parseAxis(d.y)
  if (!x || !y) return null
  return { x, y }
}

function sameConfig(a: HomingConfig, b: HomingConfig): boolean {
  const sameAxis = (x: AxisHomingConfig, y: AxisHomingConfig) =>
    x.mposMm === y.mposMm &&
    x.pulloffMm === y.pulloffMm &&
    x.positiveDirection === y.positiveDirection
  return sameAxis(a.x, b.x) && sameAxis(a.y, b.y)
}

export function HomingSettings(): React.JSX.Element {
  const base = useActiveBase()
  return (
    <SettingsPage title={tr('Homing')} table gated>
      {base ? <HomingContent base={base} /> : null}
    </SettingsPage>
  )
}

function HomingContent({ base }: { base: string }): React.JSX.Element {
  const colors = useTheme((s) => s.colors)
  const rect = useIsRect()
  // Homing mode ($Sand/HomingMode), sensor offset ($Sand/ThetaOffset, degrees),
  // and home on start ($Sand/HomeOnBoot, ON/OFF).
  const [homingMode, setHomingMode] = useState<'crash' | 'sensor'>('sensor')
  const [thetaOffset, setThetaOffset] = useState('0')
  const [homeOnBoot, setHomeOnBoot] = useState<boolean | null>(null)
  const [settingsLoaded, setSettingsLoaded] = useState(false)

  // Homing MODE, sensor offset, and home-on-boot are consulted at home/boot
  // time only, and resuming a paused job never re-homes — so firmware >=
  // SETTINGS_IN_HOLD_MIN_FW takes these writes during a pause (holdOk).
  const homingWritable = useStatus((s) => !isSettingsLocked(s.status))
  // Aligning orientation (/sand_goto) and saving config.yaml ($/… + $CD)
  // require a true Idle state.
  const tableIdle = useStatus((s) => (s.status?.state ?? 'Idle') === 'Idle')

  const load = useCallback(async () => {
    try {
      const s = await board.settings(base)
      setHomingMode((s['Sand/HomingMode'] ?? 'sensor').toLowerCase() === 'crash' ? 'crash' : 'sensor')
      setThetaOffset(String(parseInt(s['Sand/ThetaOffset'] ?? '0', 10) || 0))
      if (s['Sand/HomeOnBoot'] != null) {
        const v = s['Sand/HomeOnBoot'].toUpperCase()
        setHomeOnBoot(v === 'ON' || v === '1')
      } else {
        setHomeOnBoot(null)
      }
      setSettingsLoaded(true)
    } catch {
      // keep whatever we had
    }
  }, [base])
  useEffect(() => {
    load()
  }, [load])

  // Optimistic; revert + reload on rejection.
  const toggleHomeOnBoot = (on: boolean) => {
    const prev = homeOnBoot
    setHomeOnBoot(on)
    board.setHomeOnBoot(base, on).catch(() => {
      toast.error(homingWritable ? tr('Could not save home on start') : tr('Pause or stop the table to change home on start'))
      setHomeOnBoot(prev)
      load()
    })
  }
  const changeHomingMode = (mode: 'crash' | 'sensor') => {
    if (mode === homingMode) return
    const prev = homingMode
    setHomingMode(mode)
    board.setHomingMode(base, mode).catch(() => {
      toast.error(homingWritable ? tr('Could not save homing mode') : tr('Pause or stop the table to change the homing mode'))
      setHomingMode(prev)
      load()
    })
  }
  const commitThetaOffset = () => {
    const deg = (((Math.round(Number(thetaOffset) || 0)) % 360) + 360) % 360 // 0..359
    setThetaOffset(String(deg))
    board.setThetaOffset(base, deg).catch(() => {
      toast.error(homingWritable ? tr('Could not save sensor offset') : tr('Pause or stop the table to change the sensor offset'))
      load()
    })
  }

  return (
    <View style={{ gap: spacing.md }}>
      <Card>
        <CardTitle>{tr('Startup')}</CardTitle>
        {homeOnBoot != null ? (
          <>
            <View style={[styles.row, { opacity: homingWritable ? 1 : 0.5 }]}>
              <View style={{ flex: 1, paddingRight: spacing.md }}>
                <Text style={{ color: colors.foreground, fontWeight: font.weight.medium }}>{tr('Home on start')}</Text>
                <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm, marginTop: 2 }}>
                  {tr('Automatically home the table when it powers on.')}
                </Text>
              </View>
              <Toggle value={homeOnBoot} onValueChange={toggleHomeOnBoot} disabled={!homingWritable} />
            </View>
            <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm, marginTop: spacing.sm }}>
              {tr('If Auto-play on boot is enabled, the table still homes before starting the playlist.')}
            </Text>
          </>
        ) : settingsLoaded ? (
          <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm }}>
            {tr('Update the table\'s firmware to toggle homing on start.')}
          </Text>
        ) : (
          <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start', marginVertical: spacing.xs }} />
        )}
      </Card>

      {rect ? null : (
        <Card>
          <CardTitle>{tr('Homing mode')}</CardTitle>
          {HOMING_MODES.map(({ mode, label, desc }) => {
            const on = homingMode === mode
            return (
              <Pressable
                key={mode}
                onPress={() => changeHomingMode(mode)}
                disabled={!homingWritable}
                style={[styles.option, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.cardElevated : 'transparent', opacity: homingWritable ? 1 : 0.5 }]}
              >
                <MaterialIcons name={on ? 'radio-button-checked' : 'radio-button-unchecked'} size={20} color={on ? colors.primary : colors.mutedForeground} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.foreground, fontWeight: font.weight.medium }}>{label}</Text>
                  <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm }}>{desc}</Text>
                </View>
              </Pressable>
            )
          })}

          {homingMode === 'crash' ? (
            <View style={{ marginTop: spacing.sm, opacity: tableIdle ? 1 : 0.5 }} pointerEvents={tableIdle ? 'auto' : 'none'}>
              <AlignOrientation base={base} />
              {!tableIdle ? (
                <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm, marginTop: spacing.xs }}>
                  {tr('Aligning moves the ball, so it needs the table stopped — not just paused.')}
                </Text>
              ) : null}
            </View>
          ) : (
            <View style={{ marginTop: spacing.sm }}>
              <Text style={[styles.label, { color: colors.foreground }]}>{tr('Sensor offset (degrees)')}</Text>
              <TextInput
                value={thetaOffset}
                onChangeText={(t) => setThetaOffset(t.replace(/[^0-9]/g, ''))}
                // onBlur, not onEndEditing: react-native-web (desktop) never fires onEndEditing.
                onBlur={commitThetaOffset}
                editable={homingWritable}
                keyboardType="number-pad"
                style={[styles.input, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.foreground, opacity: homingWritable ? 1 : 0.5 }]}
              />
              <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm, marginTop: spacing.sm }}>
                {tr('Angle the radial arm is offset by — pick a value so it points East.')}
              </Text>
            </View>
          )}

          {!homingWritable ? (
            <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm, marginTop: spacing.sm }}>
              {tr('Pause or stop the table to change the homing mode or offset.')}
            </Text>
          ) : null}
        </Card>
      )}

      {rect || homingMode === 'sensor' ? (
        <SensoredHomingCard base={base} rect={rect} tableIdle={tableIdle} />
      ) : null}
    </View>
  )
}

function SensoredHomingCard({ base, rect, tableIdle }: { base: string; rect: boolean; tableIdle: boolean }): React.JSX.Element {
  const colors = useTheme((s) => s.colors)
  const [saved, setSaved] = useState<HomingConfig | null>(null)
  const [draft, setDraft] = useState<HomingDraft | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadErr, setLoadErr] = useState(false)
  const [saving, setSaving] = useState(false)

  const loadConfig = useCallback(async () => {
    setLoading(true)
    setLoadErr(false)
    try {
      const cfg = await board.readHomingConfig(base)
      setSaved(cfg)
      setDraft(toDraft(cfg))
    } catch {
      setLoadErr(true)
    } finally {
      setLoading(false)
    }
  }, [base])

  useEffect(() => {
    loadConfig()
  }, [loadConfig])

  const parsed = draft ? parseDraft(draft) : null
  const dirty = Boolean(saved && parsed && !sameConfig(saved, parsed))

  const updateAxis = (axis: 'x' | 'y', patch: Partial<AxisDraft>) => {
    setDraft((cur) => (cur ? { ...cur, [axis]: { ...cur[axis], ...patch } } : cur))
  }

  const save = async () => {
    if (!parsed || !saved || saving) return
    setSaving(true)
    try {
      await board.writeHomingConfig(base, parsed, saved)
      setSaved(parsed)
      setDraft(toDraft(parsed))
      toast.success(tr('Sensored homing saved'))
    } catch {
      toast.error(tableIdle ? tr('Could not save sensored homing settings') : tr('Stop the table to save sensored homing settings'))
    } finally {
      setSaving(false)
    }
  }

  const axes: { key: 'x' | 'y'; title: string }[] = rect
    ? [
        { key: 'x', title: tr('X axis') },
        { key: 'y', title: tr('Y axis') },
      ]
    : [
        { key: 'x', title: tr('X axis (Theta)') },
        { key: 'y', title: tr('Y axis (Rho)') },
      ]

  const inputStyle = [
    styles.input,
    { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.foreground, opacity: tableIdle ? 1 : 0.5 },
  ]

  return (
    <Card>
      <CardTitle>{tr('Sensored homing')}</CardTitle>
      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start', marginVertical: spacing.xs }} />
      ) : loadErr || !draft ? (
        <View style={{ gap: spacing.sm }}>
          <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm }}>
            {tableIdle ? tr('Could not read sensored homing config from the table.') : tr('Stop the table to read sensored homing config.')}
          </Text>
          <Button title={tr('Retry')} variant="ghost" onPress={loadConfig} style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : (
        <View style={{ gap: spacing.md }}>
          {axes.map(({ key, title }) => {
            const a = draft[key]
            return (
              <View key={key} style={[styles.axisBox, { borderColor: colors.border }]}>
                <Text style={[styles.axisTitle, { color: colors.foreground }]}>{title}</Text>

                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>mpos_mm</Text>
                    <TextInput
                      value={a.mposMm}
                      onChangeText={(t) => updateAxis(key, { mposMm: t.replace(/[^0-9.-]/g, '') })}
                      editable={tableIdle}
                      keyboardType="numbers-and-punctuation"
                      style={inputStyle}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>pulloff_mm</Text>
                    <TextInput
                      value={a.pulloffMm}
                      onChangeText={(t) => updateAxis(key, { pulloffMm: t.replace(/[^0-9.]/g, '') })}
                      editable={tableIdle}
                      keyboardType="decimal-pad"
                      style={inputStyle}
                    />
                  </View>
                </View>

                <View>
                  <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>positive_direction</Text>
                  <View style={{ opacity: tableIdle ? 1 : 0.5 }} pointerEvents={tableIdle ? 'auto' : 'none'}>
                    <Segmented<'true' | 'false'>
                      value={a.positiveDirection ? 'true' : 'false'}
                      options={[
                        { value: 'true', label: 'true' },
                        { value: 'false', label: 'false' },
                      ]}
                      onChange={(v) => updateAxis(key, { positiveDirection: v === 'true' })}
                      fill
                    />
                  </View>
                </View>
              </View>
            )
          })}

          <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm }}>
            {tr('Saving updates config.yaml on the table.')}
          </Text>

          {!tableIdle ? (
            <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm }}>
              {tr('Stop the table to save sensored homing settings.')}
            </Text>
          ) : null}

          <Button
            title={tr('Save sensored homing')}
            icon="save"
            loading={saving}
            disabled={!dirty || !tableIdle || saving}
            onPress={save}
          />
        </View>
      )}
    </Card>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: font.size.sm, fontWeight: font.weight.medium, marginBottom: spacing.sm, marginTop: spacing.sm },
  fieldLabel: { fontSize: font.size.xs, fontWeight: font.weight.medium, marginBottom: 4 },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, marginBottom: spacing.sm },
  input: { borderRadius: radius.md, borderWidth: 1, paddingHorizontal: spacing.md, minHeight: 44, fontSize: font.size.md },
  axisBox: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  axisTitle: { fontSize: font.size.md, fontWeight: font.weight.semibold },
  twoCol: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' },
})
