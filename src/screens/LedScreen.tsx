// The LEDs tab, built around the ring itself: a preview of the table's LED ring
// (lib/ledPreview.ts — the effect in the user's own colors, the ball tracker's
// dot where the sand ball is) with power at its center and brightness beneath,
// then a mode switch (Effects | Ball tracker), the controls the chosen effect
// actually reads (WLED's slider meanings — see LED_EFFECTS), and the playing /
// idle hooks. Effects are picked from a gallery sheet of rings, not a list of names.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PanResponder, Pressable, ScrollView, SectionList, StyleSheet, Text, TextInput, View, type ListViewToken, type ScrollViewInstance } from 'react-native'
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg'
import { MaterialIcons } from '@expo/vector-icons'
import { useFocusEffect, useIsFocused, useNavigation } from '@react-navigation/native'
import { board, LED_EFFECTS, ledEffectDefaults, ledEffectInputs, ledEffectsFor, ledPalettes, type LedEffectDef } from '../api/board'
import { useBoards } from '../stores/useBoards'
import { useStatus } from '../stores/useStatus'
import { useScrollLock } from '../stores/useScrollLock'
import { useTheme } from '../stores/useTheme'
import { toast } from '../stores/useToast'
import { userMessage } from '../lib/errors'
import { defaultColor, paletteColor, paletteId, ringDots, type RingLook } from '../lib/ledPreview'
import type { LedPalette } from '../lib/ledPalettes'
import type { SimParams } from '../lib/ledSim'
import { thumbGrid, SCROLL_BOTTOM_PAD, useScreenWidth } from '../lib/layout'
import { Button, Card, CardTitle, IconButton, Segmented, Select, Slider, Toggle } from '../components/ui'
import { Screen } from '../components/Screen'
import { Sheet, SheetButton, useSheetWidth } from '../components/Sheet'
import { EmptyState } from '../components/EmptyState'
import { AnimatedLedRing, LedRing, useLedClock, useReduceMotion } from '../components/LedRing'
import { useIsRect } from '../components/RectTable'
import type { TabNav } from '../navigation'
import type { LedOverride } from '../api/status'
import { radius, spacing, font } from '../theme'
import { midSentence, tr, trn } from '../i18n'

// A curated swatch grid (no native color-picker dep). Bare RRGGBB.
const SWATCHES = [
  '#FF0000', '#FF6000', '#FFB000', '#FFE000', '#A0FF00', '#22FF55',
  '#00FFA0', '#00FFFF', '#0090FF', '#0030FF', '#7000FF', '#B000FF',
  '#FF00E0', '#FF0080', '#FFFFFF', '#FFB060', '#60C0FF', '#FF4040',
]

// The gallery: every effect but 'ball' (its own mode) and 'off' (the power button).
// The gallery, grouped by character so 37 effects scan as five short rows of
// choices. Every effect but 'ball' (its own mode) and 'off' (the power button)
// appears exactly once — an effect missing from a group lands in "More".
// Our effects first in each group, then the ported WLED ones (firmware with
// WLED's effects only); a group with none of a table's effects is dropped.
const GROUPS: { title: string; names: string[] }[] = [
  { get title() { return tr('Calm') }, names: ['static', 'breathe', 'candle', 'gradient', 'sine', 'aurora', 'pacifica', 'colorwaves', 'plasma',
    'fade', 'sunrise', 'lake', 'blends', 'palette', 'phased', 'wavesins', 'flow', 'flow_stripe'] },
  { get title() { return tr('Color') }, names: ['rainbow', 'colorloop', 'pride', 'bpm', 'running', 'theater', 'chase', 'railway',
    'dynamic', 'dynamic_smooth', 'random_colors', 'colorful', 'theater_rainbow', 'rainbow_runner', 'sweep', 'sweep_random',
    'wipe_random', 'chase_2', 'chase_3', 'tri_wipe', 'tri_fade', 'solid_pattern', 'solid_pattern_tri', 'traffic_light'] },
  { get title() { return tr('Motion') }, names: ['scan', 'dualscan', 'sinelon', 'juggle', 'multicomet', 'meteor', 'bouncing', 'ripple', 'drip', 'wipe', 'dissolve',
    'scanner', 'scanner_dual', 'lighthouse', 'stream', 'stream_2', 'chase_random', 'chase_rainbow', 'chase_flash', 'chase_flash_rnd',
    'running_dual', 'saw', 'two_dots', 'oscillate', 'rolling_balls', 'meteor_smooth', 'sinelon_dual', 'sinelon_rainbow', 'tetrix',
    'loading', 'icu', 'android', 'percent', 'washing_machine', 'chunchun', 'dancing_shadows', 'halloween_eyes'] },
  { get title() { return tr('Sparkle') }, names: ['twinkle', 'sparkle', 'glitter', 'fireworks', 'fire',
    'sparkle_dark', 'sparkle_plus', 'solid_glitter', 'fairy', 'fairytwinkle', 'colortwinkles', 'twinklefox', 'twinklecat', 'twinkleup',
    'spots', 'spots_fade', 'popcorn', 'rain', 'ripple_rainbow', 'fireworks_starburst', 'fireworks_1d', 'dissolve_rnd', 'fire_flicker', 'candle_multi'] },
  { get title() { return tr('Flash') }, names: ['lightning', 'strobe', 'heartbeat', 'police', 'blink', 'blink_rainbow', 'strobe_rainbow', 'strobe_mega', 'tv_simulator'] },
  { get title() { return tr('Noise') }, names: ['noise_1', 'noise_2', 'noise_3', 'noise_4', 'fill_noise', 'noise_pal', 'phased_noise', 'perlin_move'] },
  // WLED's matrix effects: drawn on a 16 x 16 grid, the strip shows its outline.
  { title: '2D', names: ['polar_lights', 'metaballs', 'distortion_waves', 'plasma_ball', 'noise2d', 'firenoise', 'soap', 'octopus',
    'black_hole', 'julia', 'hiphotic', 'lissajous', 'frizzles', 'sindots', 'drift', 'drift_rose', 'sun_radiation', 'colored_bursts',
    'squared_swirl', 'tartan', 'waving_cell', 'pulser', 'dna', 'dna_spiral', 'matrix', 'game_of_life', 'crazy_bees', 'ghost_rider',
    'spaceships', 'blobs', 'rotozoomer'] },
]
// Rainbow's "Size" (WLED) is 16 << (intensity / 29) hue steps across the ring
// (Leds.cpp EFFECT_RAINBOW): only 9 sizes, each double the last. A smooth slider
// sat dead for 29 steps and then jumped, so it snaps to the 9 and names them.
const RAINBOW_STEP = 29
function rainbowSize(ix: number): string {
  const level = Math.min(8, Math.floor(ix / RAINBOW_STEP))
  if (level < 4) return tr('{fraction} rainbow', { fraction: `1/${2 ** (4 - level)}` })
  const n = 2 ** (level - 4)
  return trn(n, '{n} rainbow', '{n} rainbows')
}
/** Slider step + readout for an effect's intensity (only rainbow is stepped). */
const ixSlider = (effect: string) => (effect === 'rainbow' ? { step: RAINBOW_STEP, format: rainbowSize } : {})

function galleryGroups(effects: LedEffectDef[]): { title: string; effects: LedEffectDef[] }[] {
  const all = effects.filter((e) => e.name !== 'ball' && e.name !== 'off')
  const grouped = new Set(GROUPS.flatMap((g) => g.names))
  const more = all.filter((e) => !grouped.has(e.name))
  return [
    ...GROUPS.map((g) => ({ title: g.title, effects: g.names.flatMap((n) => all.filter((e) => e.name === n)) })),
    ...(more.length ? [{ title: tr('More'), effects: more }] : []),
  ].filter((g) => g.effects.length > 0)
}
/** Display label for an effect name (falls back to the raw name). */
const effectLabel = (name: string) => LED_EFFECTS.find((e) => e.name === name)?.label ?? name

// $LED/IdleTimeout, in minutes: the firmware takes 0 (never) to 1440 (24 h).
const IDLE_TIMEOUT_MAX = 1440
const IDLE_TIMEOUT_DEFAULT = 30
function idleTimeoutLabel(m: number): string {
  if (m % 60 === 0) return trn(m / 60, '{n} hour', '{n} hours')
  return tr('{m} min', { m })
}
// What renders behind the ball's blob: a solid color, black, or a live effect.
const bgOptions = (effects: LedEffectDef[]) => [
  { value: 'static', label: tr('Solid color') },
  { value: 'off', label: tr('Off (black)') },
  ...effects.filter((e) => e.name !== 'ball' && e.name !== 'off' && e.name !== 'static').map((e) => ({ value: e.name, label: e.label })),
]

const HEX_RE = /^#?[0-9a-fA-F]{6}$/

const WHEEL_SIZE = 240

/**
 * Rate-limit live updates (e.g. dragging the color wheel) so we preview on the
 * table without flooding the firmware. `run` fires on the leading edge then at
 * most once per `ms`; `flush` cancels any pending call and fires immediately
 * (use it on release so the final value always lands).
 */
function useThrottledSend(ms: number) {
  const last = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<(() => void) | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const run = useCallback((fn: () => void) => {
    const wait = ms - (Date.now() - last.current)
    if (wait <= 0) {
      last.current = Date.now()
      fn()
    } else {
      pending.current = fn
      if (!timer.current) {
        timer.current = setTimeout(() => {
          timer.current = null
          last.current = Date.now()
          const f = pending.current
          pending.current = null
          f?.()
        }, wait)
      }
    }
  }, [ms])
  const flush = useCallback((fn: () => void) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    pending.current = null
    last.current = Date.now()
    fn()
  }, [])
  return useMemo(() => ({ run, flush }), [run, flush])
}

export function LedScreen() {
  const colors = useTheme((s) => s.colors)
  const navigation = useNavigation<TabNav>()
  const width = useScreenWidth()
  const scrollLocked = useScrollLock((s) => s.locked)
  const focused = useIsFocused()
  const reduceMotion = useReduceMotion()
  const base = useBoards((s) => s.getActiveBase())
  const status = useStatus((s) => s.status)

  const [effect, setEffect] = useState('off')
  // What the strip is really showing, and what is holding it apart from
  // `effect` (a Run/Idle state hook, or Still Sands quiet hours). Reported by
  // firmware v0.1.19+; older boards report only `effect`, so these mirror it.
  const [active, setActive] = useState('off')
  const [override, setOverride] = useState<LedOverride | null>(null)
  const [palette, setPalette] = useState('rainbow')
  const [color, setColor] = useState('#FFB060')
  const [color2, setColor2] = useState('#0040FF')
  const [brightness, setBrightness] = useState(40)
  const [speed, setSpeed] = useState(50)
  const [intensity, setIntensity] = useState(128)
  // Older firmware has no $LED/Intensity (and rejects the key): show the slider
  // only when /sand_settings reports it.
  const [hasIntensity, setHasIntensity] = useState(false)
  // Strip length: sizes the ring preview, and (as the $LED/Count feature check)
  // gates the link to Settings › LED strip, where count + color order live.
  const [ledCount, setLedCount] = useState<number | null>(null)
  const [direction, setDirection] = useState<'cw' | 'ccw'>('cw')
  const [align, setAlign] = useState(0)
  // Ball-effect controls (blob/background brightness, background sub-effect, size).
  const [ballBright, setBallBright] = useState(255)
  const [ballBgBright, setBallBgBright] = useState(255)
  const [ballSize, setBallSize] = useState(3)
  const [ballBg, setBallBg] = useState('static')
  const [runEffect, setRunEffect] = useState('none')
  const [idleEffect, setIdleEffect] = useState('none')
  // $LED/IdleTimeout minutes (0 = never); null = firmware without it, so no control.
  const [idleTimeout, setIdleTimeout] = useState<number | null>(null)
  const [idleTimeoutText, setIdleTimeoutText] = useState(String(IDLE_TIMEOUT_DEFAULT))
  const [hasLed, setHasLed] = useState<boolean | null>(null)
  const [galleryOpen, setGalleryOpen] = useState(false)
  // The palette sheet, and which effect its Default tile previews (the effect,
  // or the ball tracker's background).
  const [paletteFor, setPaletteFor] = useState<string | null>(null)
  // LED/Palettes: how many palettes the table has. Absent = firmware before
  // WLED's palettes: the original eight, which recolor only the auto-hue effects.
  const [paletteCount, setPaletteCount] = useState<number | null>(null)
  // Throttle live color previews while dragging the wheel (final value is flushed
  // on release) so we don't fire a command on every move.
  const colorThrottle = useThrottledSend(500)
  const color2Throttle = useThrottledSend(500)
  const alignThrottle = useThrottledSend(150)

  // Remember the last "on" effect so the power button can restore it.
  const lastOnRef = useRef('rainbow')
  // Effect to restore when switching from Ball tracker back to Effects.
  const lastNonBallRef = useRef('static')
  // When the user last touched the brightness slider, so the 1s status poll
  // doesn't clobber the value mid-drag / right after release (same idea as the
  // table speed slider holding through the poll).
  const brightnessTouchedRef = useRef(0)

  const loadSettings = useCallback(async () => {
    if (!base) return
    try {
      const s = await board.settings(base)
      if (s['LED/Effect']) {
        setEffect(s['LED/Effect'])
        setActive(s['LED/Effect'])  // corrected by the first status poll
      }
      if (s['LED/Palette']) setPalette(s['LED/Palette'])
      if (s['LED/Color']) setColor(`#${s['LED/Color'].replace(/^#/, '')}`)
      if (s['LED/Color2']) setColor2(`#${s['LED/Color2'].replace(/^#/, '')}`)
      if (s['LED/Brightness']) setBrightness(Number(s['LED/Brightness']))
      if (s['LED/Speed']) setSpeed(Number(s['LED/Speed']))
      if (s['LED/Intensity'] != null) setIntensity(Number(s['LED/Intensity']) || 0)
      setHasIntensity('LED/Intensity' in s)
      setLedCount(s['LED/Count'] != null ? Number(s['LED/Count']) || null : null)
      setPaletteCount(s['LED/Palettes'] != null ? Number(s['LED/Palettes']) || null : null)
      if (s['LED/Direction']) setDirection(s['LED/Direction'] === 'ccw' ? 'ccw' : 'cw')
      if (s['LED/Align'] != null) setAlign(Number(s['LED/Align']) || 0)
      if (s['LED/BallSize'] != null) setBallSize(Number(s['LED/BallSize']) || 3)
      if (s['LED/BallBright'] != null) setBallBright(Number(s['LED/BallBright']) || 0)
      if (s['LED/BallBgBright'] != null) setBallBgBright(Number(s['LED/BallBgBright']) || 0)
      if (s['LED/BallBg']) setBallBg(s['LED/BallBg'])
      if (s['LED/RunEffect']) setRunEffect(s['LED/RunEffect'])
      if (s['LED/IdleEffect']) setIdleEffect(s['LED/IdleEffect'])
      const it = 'LED/IdleTimeout' in s ? Number(s['LED/IdleTimeout']) || 0 : null
      setIdleTimeout(it)
      if (it) setIdleTimeoutText(String(it))
      if (s['LED/Effect'] && s['LED/Effect'] !== 'off') lastOnRef.current = s['LED/Effect']
      setHasLed('LED/Effect' in s)
    } catch {
      setHasLed(null)
    }
  }, [base])

  // Re-read on focus (the strip's count may have changed in Settings › LED
  // strip) and on a firmware change (an OTA can add settings, like
  // LED/Intensity, that gate whole controls) — this tab stays mounted.
  const fw = status?.fw
  useFocusEffect(
    useCallback(() => {
      loadSettings()
    }, [loadSettings, fw])
  )

  useEffect(() => {
    if (status?.led) {
      setEffect(status.led.effect)
      setActive(status.led.active)
      setOverride(status.led.override)
      if (Date.now() - brightnessTouchedRef.current > 1500) setBrightness(status.led.brightness)
      if (status.led.effect !== 'off') lastOnRef.current = status.led.effect
    }
  }, [status?.led?.effect, status?.led?.active, status?.led?.override, status?.led?.brightness])

  const send = (fn: () => Promise<void>) => {
    if (!base) return
    fn().catch((e) => toast.error(userMessage(e, 'update the LEDs')))
  }

  // `resetSliders` only from the effect gallery (WLED's "use effect defaults"): the
  // power button and the mode switch restore an effect and must keep the user's tuning.
  const applyEffect = (e: string, resetSliders = false) => {
    setEffect(e)
    // An explicit choice outranks a state hook on the board too, so show it
    // immediately instead of waiting a poll. Still Sands is the exception: it
    // holds the strip off whatever the effect is, so don't promise light.
    if (override !== 'quiet') {
      setActive(e)
      setOverride(null)
    }
    if (e !== 'off') lastOnRef.current = e
    const d = ledEffectDefaults(e)
    const reset = resetSliders ? { speed: d.speed, intensity: hasIntensity ? d.intensity : undefined } : undefined
    if (reset) {
      setSpeed(reset.speed)
      if (reset.intensity != null) setIntensity(reset.intensity)
    }
    send(() => board.setLedEffect(base!, e, reset))
  }

  // Playing / idle hooks. Like the web app, you SAVE THE CURRENT effect as the
  // hook instead of picking a different one from a list — the board only stores
  // an effect per hook (palette/colours/speed/brightness are global), so this
  // captures exactly what's showing, already previewed on the table.
  const saveHook = (which: 'run' | 'idle') => {
    if (which === 'run') { setRunEffect(effect); send(() => board.setLedRunEffect(base!, effect)) }
    else { setIdleEffect(effect); send(() => board.setLedIdleEffect(base!, effect)) }
    // Name the saved effect: "Off" is a legitimate choice but a silent one, and
    // saving it by accident is what makes the LEDs look broken later.
    const saved = effect === 'off' ? tr('LEDs off') : effectLabel(effect)
    toast.success(which === 'run' ? tr('Playing effect saved: {effect}', { effect: saved }) : tr('Idle effect saved: {effect}', { effect: saved }))
  }
  // Toggle on restores the minutes in the field (30 the first time); off sends 0.
  const saveIdleTimeout = (m: number) => {
    setIdleTimeout(m)
    send(() => board.setLedIdleTimeout(base!, m))
  }
  // Clamp on blur so the field always shows what the table will use.
  const commitIdleTimeoutText = () => {
    const m = Math.min(IDLE_TIMEOUT_MAX, Math.max(1, Number(idleTimeoutText) || IDLE_TIMEOUT_DEFAULT))
    setIdleTimeoutText(String(m))
    if (m !== idleTimeout) saveIdleTimeout(m)
  }
  const clearHook = (which: 'run' | 'idle') => {
    if (which === 'run') { setRunEffect('none'); send(() => board.setLedRunEffect(base!, 'none')) }
    else { setIdleEffect('none'); send(() => board.setLedIdleEffect(base!, 'none')) }
  }

  // Judge on/off by what the strip is SHOWING, not by the stored effect: with
  // $LED/IdleEffect=off the board keeps the strip dark while $LED/Effect still
  // reads "rainbow", and a power button reading "on" against dark LEDs is how
  // this looked like "only brightness 0 works".
  const isOn = active !== 'off'
  const togglePower = () => applyEffect(isOn ? 'off' : lastOnRef.current || 'rainbow')
  // Still Sands overrides in memory and outranks an effect change, so the power
  // button genuinely cannot help until quiet hours end -- say so instead.
  const powerBlocked = override === 'quiet'
  // Only worth explaining when the hook is showing something OTHER than what
  // the user picked — a hook that happens to match is not a surprise.
  const overrideNote =
    override === 'quiet'
      ? tr('Still Sands is holding the LEDs off during quiet hours. They come back when quiet hours end.')
      : override === 'timeout'
        ? tr('Turned off after {time} idle. They come back on when you turn them on or the table starts moving.', { time: idleTimeoutLabel(idleTimeout || IDLE_TIMEOUT_DEFAULT) })
      : (override === 'run' || override === 'idle') && active !== effect
        ? tr('Showing “{active}” instead of “{effect}”: the “{which}” effect below is set to it. Clear that, or pick an effect to override it until the table next starts or stops.', {
            active: effectLabel(active),
            effect: effectLabel(effect),
            which: override === 'run' ? tr('While playing') : tr('While idle'),
          })
        : null

  // The ball tracker follows θ, which a rectangular (CoreXY) table doesn't have:
  // the firmware shows only its background there, so the mode isn't offered.
  const rect = useIsRect()
  const isBall = !rect && effect === 'ball'
  // Remember the last non-ball effect so switching back to Effects can restore it.
  useEffect(() => {
    if (effect !== 'ball' && effect !== 'off') lastNonBallRef.current = effect
  }, [effect])
  const switchMode = (m: 'effects' | 'ball') => {
    if (m === 'ball' && !isBall) applyEffect('ball')
    else if (m === 'effects' && isBall) applyEffect(lastNonBallRef.current || 'static')
  }

  const wledPalettes = paletteCount != null
  // Firmware with WLED's palettes also has its effects (the same release).
  const effects = ledEffectsFor(wledPalettes)
  const palettes = ledPalettes(paletteCount)
  const paletteLabel = palettes[paletteId(palette)]?.label ?? palettes[0].label
  const inputs = ledEffectInputs(effect, wledPalettes)
  // What the ball's background sub-effect reads, so we can expose its controls.
  const bgInputs = ledEffectInputs(ballBg, wledPalettes)
  // A picked palette replaces the effect's first color (WLED): its picker would do nothing.
  const paletteRecolors = inputs.palette === 'wled' && paletteId(palette) !== 0
  const pickPalette = (p: string) => { setPalette(p); send(() => board.setLedPalette(base!, p)) }

  // The ring preview: the user's ring size (clamped so it still reads as a ring),
  // and for the ball tracker, the blob where the sand ball is right now.
  const dotCount = Math.max(12, Math.min(72, ledCount ?? 48))
  const turn = rect ? -1 : ((((status?.theta ?? 0) / (2 * Math.PI)) % 1) + 1) % 1
  const ballAt = rect ? -1 : ((direction === 'ccw' ? 1 - turn : turn) + align / 360) % 1
  const look: RingLook = { color, color2, palette, wledPalettes, ball: { at: ballAt, size: ballSize, bg: ballBg } }
  // The same settings, for the firmware-effect simulation that animates the rings.
  const sim: SimParams = {
    effect: isOn ? active : 'off',
    speed,
    intensity: hasIntensity ? intensity : 128,
    palette,
    wledPalettes,
    ring: !rect,
    color,
    color2,
    ball: { bg: ballBg, bgBright: ballBgBright, bright: ballBright, size: ballSize, dir: direction, align, angle: turn },
  }
  // Animate only while someone can see it: tab in front, gallery closed, and
  // never under Reduce Motion (the rings then show a still sketch).
  const animate = focused && !reduceMotion
  // A rectangular table's strip is drawn round the rectangle: as wide as fits.
  const ringSize = Math.min(rect ? 340 : 240, width - spacing.lg * 4)

  if (!base) {
    return (
      <Screen title={tr('LEDs')}>
        <EmptyState icon="lightbulb-outline" text={tr('No table connected. Add one in Settings.')} />
      </Screen>
    )
  }
  if (hasLed === false) {
    return (
      <Screen title={tr('LEDs')}>
        <EmptyState icon="lightbulb-outline" text={tr('This table has no LEDs set up.')} />
      </Screen>
    )
  }

  return (
    <Screen title={tr('LEDs')}>
      <ScrollView scrollEnabled={!scrollLocked} contentContainerStyle={{ padding: spacing.lg, paddingBottom: SCROLL_BOTTOM_PAD, gap: spacing.lg }}>
        {/* The ring itself, as the table shows it: tap its center to switch the LEDs on or off. */}
        <Card style={styles.hero}>
          <AnimatedLedRing
            params={sim}
            count={dotCount}
            leds={ledCount ?? 48}
            animate={animate && isOn && !galleryOpen}
            still={ringDots(isOn ? active : 'off', dotCount, look)}
            size={ringSize}
            brightness={brightness}
          >
            <Pressable
              onPress={togglePower}
              disabled={powerBlocked}
              accessibilityRole="switch"
              accessibilityState={{ checked: isOn, disabled: powerBlocked }}
              accessibilityLabel={tr('LEDs')}
              hitSlop={8}
              style={({ pressed }) => [
                styles.power,
                isOn
                  ? { backgroundColor: colors.primary }
                  : { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
                { opacity: powerBlocked ? 0.45 : pressed ? 0.85 : 1 },
              ]}
            >
              <MaterialIcons name="power-settings-new" size={30} color={isOn ? colors.primaryForeground : colors.foreground} />
            </Pressable>
          </AnimatedLedRing>
          <View style={styles.heroCaption}>
            <Text numberOfLines={1} style={[styles.heroTitle, { color: colors.foreground }]}>
              {isOn ? effectLabel(active) : tr('Off||LEDs')}
            </Text>
            <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm }}>
              {powerBlocked ? tr('Still Sands quiet hours') : isOn ? `${override === 'run' ? `${tr('While playing')} · ` : override === 'idle' ? `${tr('While idle')} · ` : ''}${asPercent255(brightness)}` : tr('Tap the button to turn on')}
            </Text>
          </View>
          {overrideNote ? <Text style={[styles.hint, { color: colors.mutedForeground, textAlign: 'center' }]}>{overrideNote}</Text> : null}
          <View style={{ alignSelf: 'stretch' }}>
            <SliderRow
              label={tr('Brightness')}
              value={brightness}
              min={0}
              max={255}
              format={asPercent255}
              onChange={(v) => { brightnessTouchedRef.current = Date.now(); setBrightness(v) }}
              onComplete={(v) => { brightnessTouchedRef.current = Date.now(); send(() => board.setLedBrightness(base, v)) }}
            />
          </View>
        </Card>

        {rect ? null : (
          <Segmented
            fill
            value={isBall ? 'ball' : 'effects'}
            options={[{ value: 'effects', label: tr('Effects') }, { value: 'ball', label: tr('Ball tracker') }]}
            onChange={switchMode}
          />
        )}

        {isBall ? (
          <>
            <Card style={{ gap: spacing.lg }}>
              <Text style={[styles.hint, { color: colors.mutedForeground }]}>{tr('A glowing dot follows the sand ball around the ring.')}</Text>
              <ColorField
                label={tr('Dot color')}
                value={color}
                onChange={(hex) => { setColor(hex); colorThrottle.run(() => board.setLedColor(base, hex).catch(() => {})) }}
                onCommit={(hex) => { setColor(hex); colorThrottle.flush(() => send(() => board.setLedColor(base, hex))) }}
              />
              <SliderRow label={tr('Dot brightness')} value={ballBright} min={0} max={255} format={asPercent255} onChange={setBallBright} onComplete={(v) => send(() => board.setLedBallBright(base, v))} />
              <SliderRow label={tr('Glow size (LEDs)')} value={ballSize} min={1} max={30} onChange={setBallSize} onComplete={(v) => send(() => board.setLedBallSize(base, v))} />
              <View>
                <Text style={[styles.label, { color: colors.foreground }]}>{tr('Direction')}</Text>
                <Segmented
                  fill
                  value={direction}
                  options={[{ value: 'cw', label: tr('Clockwise') }, { value: 'ccw', label: tr('Counter-clockwise') }]}
                  onChange={(d) => { setDirection(d); send(() => board.setLedDirection(base, d)) }}
                />
              </View>
              <SliderRow
                label={tr('Alignment')}
                value={align}
                min={0}
                max={359}
                format={(v) => `${Math.round(v)}°`}
                onChange={(v) => { setAlign(v); alignThrottle.run(() => board.setLedAlign(base, v).catch(() => {})) }}
                onComplete={(v) => { setAlign(v); alignThrottle.flush(() => send(() => board.setLedAlign(base, v))) }}
              />
            </Card>

            <Card style={{ gap: spacing.lg }}>
              <View>
                <CardTitle>{tr('Behind the dot')}</CardTitle>
                <Select value={ballBg} options={bgOptions(effects)} onChange={(bg) => { setBallBg(bg); send(() => board.setLedBallBg(base, bg)) }} />
              </View>
              {bgInputs.palette ? (
                <PaletteRow label={paletteLabel} color={paletteSwatchColor(palette, ballBg, look)} speed={speed} animate={animate} onPress={() => setPaletteFor(ballBg)} />
              ) : null}
              {ballBg === 'static' || bgInputs.color2 ? (
                <ColorField
                  label={ballBg === 'static' ? tr('Background color') : tr('Second color')}
                  value={color2}
                  onChange={(hex) => { setColor2(hex); color2Throttle.run(() => board.setLedColor2(base, hex).catch(() => {})) }}
                  onCommit={(hex) => { setColor2(hex); color2Throttle.flush(() => send(() => board.setLedColor2(base, hex))) }}
                />
              ) : null}
              {ballBg !== 'static' && ballBg !== 'off' && bgInputs.color && !bgInputs.color2 && !bgInputs.palette ? (
                <Text style={[styles.hint, { color: colors.mutedForeground }]}>{tr('This background reuses the dot color above (the firmware shares one color for both).')}</Text>
              ) : null}
              {ballBg !== 'off' ? (
                <SliderRow label={tr('Background brightness')} value={ballBgBright} min={0} max={255} format={asPercent255} onChange={setBallBgBright} onComplete={(v) => send(() => board.setLedBallBgBright(base, v))} />
              ) : null}
              {/* An animated background reads the one shared $LED/Intensity, with its own WLED meaning. */}
              {hasIntensity && ballBg !== 'static' && ballBg !== 'off' && bgInputs.intensity ? (
                <SliderRow label={tr('Background {input}', { input: midSentence(tr(bgInputs.intensity), true) })} value={intensity} min={0} max={255} {...ixSlider(ballBg)} onChange={setIntensity} onComplete={(v) => send(() => board.setLedIntensity(base, v))} />
              ) : null}
            </Card>
          </>
        ) : (
          <Card style={{ gap: spacing.lg }}>
            {/* The effect is the big choice: a row that opens the gallery, previewed in your colors. */}
            <Pressable
              onPress={() => setGalleryOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={tr('Effect, {effect}. Browse effects', { effect: effectLabel(effect) })}
              style={({ pressed }) => [styles.effectRow, { opacity: pressed ? 0.7 : 1 }]}
            >
              <LedRing dots={ringDots(effect, 16, look)} size={rect ? 60 : 44} glow={false} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm }}>{tr('Effect')}</Text>
                <Text numberOfLines={1} style={[styles.effectName, { color: colors.foreground }]}>{effectLabel(effect)}</Text>
              </View>
              <Text style={{ color: colors.primary, fontSize: font.size.md, fontWeight: font.weight.medium }}>{tr('Browse||effects or palettes')}</Text>
              <MaterialIcons name="chevron-right" size={22} color={colors.primary} />
            </Pressable>

            {inputs.palette ? (
              <PaletteRow label={paletteLabel} color={paletteSwatchColor(palette, effect, look)} speed={speed} animate={animate} onPress={() => setPaletteFor(effect)} />
            ) : null}
            {inputs.color && paletteRecolors ? (
              <Text style={[styles.hint, { color: colors.mutedForeground }]}>
                {inputs.color2
                  ? tr('The palette replaces the first color. Pick Default to choose your own.')
                  : tr('The palette sets the colors. Pick Default to choose your own.')}
              </Text>
            ) : null}
            {inputs.color && !paletteRecolors ? (
              <ColorField
                label={inputs.color2 ? tr('First color') : tr('Color')}
                value={color}
                onChange={(hex) => { setColor(hex); colorThrottle.run(() => board.setLedColor(base, hex).catch(() => {})) }}
                onCommit={(hex) => { setColor(hex); colorThrottle.flush(() => send(() => board.setLedColor(base, hex))) }}
              />
            ) : null}
            {inputs.color2 ? (
              <ColorField
                label={tr('Second color')}
                value={color2}
                onChange={(hex) => { setColor2(hex); color2Throttle.run(() => board.setLedColor2(base, hex).catch(() => {})) }}
                onCommit={(hex) => { setColor2(hex); color2Throttle.flush(() => send(() => board.setLedColor2(base, hex))) }}
              />
            ) : null}
            {inputs.speed !== false ? (
              <SliderRow label={tr(inputs.speed ?? 'Speed')} value={speed} min={1} max={255} onChange={setSpeed} onComplete={(v) => send(() => board.setLedSpeed(base, v))} />
            ) : null}
            {hasIntensity && inputs.intensity ? (
              <SliderRow label={tr(inputs.intensity)} value={intensity} min={0} max={255} {...ixSlider(effect)} onChange={setIntensity} onComplete={(v) => send(() => board.setLedIntensity(base, v))} />
            ) : null}
          </Card>
        )}

        <Card>
          <CardTitle>{tr('While playing or idle')}</CardTitle>
          <Text style={[styles.hint, { color: colors.mutedForeground }]}>
            {tr('Switch effects automatically when the table starts or stops. “Save current” stores the effect showing now; palette, colors, speed and brightness are shared.')}
          </Text>
          {([
            { which: 'run' as const, label: tr('While playing'), saved: runEffect },
            { which: 'idle' as const, label: tr('While idle'), saved: idleEffect },
          ]).map(({ which, label, saved }) => {
            const set = saved !== 'none' && saved !== ''
            // A saved "Off" holds the strip dark for good in that state — the
            // row has to say so rather than read like a harmless value.
            return (
              <View key={which} style={[styles.hookRow, { borderTopColor: colors.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.foreground, fontWeight: font.weight.medium }}>{label}</Text>
                  <Text style={{ color: set && saved === 'off' ? colors.destructive : colors.mutedForeground, fontSize: font.size.sm }}>
                    {!set ? tr('Not set||LED effect') : saved === 'off' ? tr('Off — the LEDs stay dark') : effectLabel(saved)}
                  </Text>
                </View>
                <Button title={tr('Save current')} variant="secondary" onPress={() => saveHook(which)} />
                {set ? <IconButton icon="close" size={20} color={colors.mutedForeground} label={which === 'run' ? tr('Clear the while playing effect') : tr('Clear the while idle effect')} onPress={() => clearHook(which)} /> : null}
              </View>
            )
          })}
          {idleTimeout != null ? (
            <View style={[styles.hookRow, { borderTopColor: colors.border, flexDirection: 'column', alignItems: 'stretch' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Text style={{ flex: 1, color: colors.foreground, fontWeight: font.weight.medium }}>{tr('Turn off when idle')}</Text>
                <Toggle
                  value={idleTimeout > 0}
                  onValueChange={(v) => saveIdleTimeout(v ? Math.min(IDLE_TIMEOUT_MAX, Math.max(1, Number(idleTimeoutText) || IDLE_TIMEOUT_DEFAULT)) : 0)}
                />
              </View>
              {idleTimeout > 0 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Text style={{ color: colors.mutedForeground }}>{tr('After')}</Text>
                  <TextInput
                    value={idleTimeoutText}
                    onChangeText={(t) => setIdleTimeoutText(t.replace(/[^0-9]/g, '').slice(0, 4))}
                    // onBlur, not onEndEditing: react-native-web (desktop) never fires onEndEditing.
                    onBlur={commitIdleTimeoutText}
                    onSubmitEditing={commitIdleTimeoutText}
                    keyboardType="number-pad"
                    returnKeyType="done"
                    maxLength={4}
                    accessibilityLabel={tr('Minutes idle before the LEDs turn off')}
                    style={[styles.numInput, { color: colors.foreground, backgroundColor: colors.inputBackground, borderColor: colors.border }]}
                  />
                  <Text style={{ color: colors.mutedForeground }}>{tr('minutes')}</Text>
                </View>
              ) : null}
              <Text style={[styles.hint, { color: colors.mutedForeground }]}>
                {idleTimeout > 0 ? `${tr('1 to {max} minutes (24 hours).', { max: IDLE_TIMEOUT_MAX })} ` : ''}
                {tr("Counts while the table sits still, including a playlist's pause between patterns. A paused pattern keeps them on.")}
              </Text>
            </View>
          ) : null}
        </Card>

        {/* Strip setup lives in Settings (it's what the strip IS, set once, not what
            it shows); a pointer stays here, where people look for it. */}
        {ledCount != null ? (
          <Pressable
            onPress={() => navigation.navigate('Settings', { screen: 'LedStrip', initial: false })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.stripLink, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.foreground, fontWeight: font.weight.medium }}>{tr('LED strip')}</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm }}>{tr('{ledCount} LEDs · count and color order, in Settings', { ledCount })}</Text>
            </View>
            <MaterialIcons name="chevron-right" size={22} color={colors.mutedForeground} />
          </Pressable>
        ) : null}
      </ScrollView>

      <Sheet
        variant="page"
        visible={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        title={tr('Effects')}
        trailing={<SheetButton title={tr('Done')} prominent onPress={() => setGalleryOpen(false)} />}
      >
        <EffectGallery effects={effects} value={effect} look={look} sim={sim} leds={ledCount ?? 48} animate={animate} onPick={(e) => applyEffect(e, true)} />
      </Sheet>

      <Sheet
        variant="page"
        visible={paletteFor != null}
        onClose={() => setPaletteFor(null)}
        title={tr('Palettes')}
        trailing={<SheetButton title={tr('Done')} prominent onPress={() => setPaletteFor(null)} />}
      >
        <PaletteGrid palettes={palettes} value={palette} effect={paletteFor ?? effect} look={look} onChange={pickPalette} />
      </Sheet>
    </Screen>
  )
}

/** Every effect as a ring in the user's colors, ANIMATED (lib/ledSim.ts) while
 * its row is on screen, grouped by character. Tapping one plays it on the table
 * right away and the sheet stays open to try another. Rows scrolled out of view
 * stop animating, and on-screen tiles draw every other firmware frame (~15 fps;
 * the simulation itself keeps full speed), so a screenful of rings stays smooth.
 * Rendered INSIDE the sheet so it sizes from the sheet's width. */
function EffectGallery({ effects, value, look, sim, leds, animate, onPick }: { effects: LedEffectDef[]; value: string; look: RingLook; sim: SimParams; leds: number; animate: boolean; onPick: (name: string) => void }) {
  const colors = useTheme((s) => s.colors)
  const rect = useIsRect()
  const { cols, thumb } = thumbGrid(useSheetWidth(), spacing.md, rect)
  const ring = thumb - 10 // tile border (2) + padding (3), both sides
  const sections = useMemo(
    () =>
      galleryGroups(effects).map((g) => ({
        title: g.title,
        data: Array.from({ length: Math.ceil(g.effects.length / cols) }, (_, r) => ({
          key: `${g.title}-${r}`,
          effects: g.effects.slice(r * cols, r * cols + cols),
        })),
      })),
    [cols, effects]
  )
  // Which rows are on screen — only those animate.
  const [visible, setVisible] = useState<Set<string>>(() => new Set())
  const onViewable = useRef(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    setVisible(new Set(viewableItems.map((v) => String(v.key))))
  }).current
  const viewability = useRef({ itemVisiblePercentThreshold: 10 }).current

  return (
    <SectionList
      sections={sections}
      keyExtractor={(row) => row.key}
      stickySectionHeadersEnabled={false}
      onViewableItemsChanged={onViewable}
      viewabilityConfig={viewability}
      contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: spacing.xl }}
      renderSectionHeader={({ section }) => (
        <Text style={[styles.groupTitle, { color: colors.mutedForeground }]}>{section.title}</Text>
      )}
      renderItem={({ item: row }) => (
        <View style={styles.galleryRow}>
          {row.effects.map((e) => {
            const on = e.name === value
            return (
              <Pressable
                key={e.name}
                onPress={() => onPick(e.name)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={e.label}
                style={({ pressed }) => [styles.tile, { opacity: pressed ? 0.7 : 1 }]}
              >
                <View style={[styles.tileRing, { borderColor: on ? colors.primary : 'transparent', borderRadius: rect ? radius.lg : 999 }]}>
                  <AnimatedLedRing
                    // Preview what a tap gives: picking an effect resets speed and
                    // intensity to its defaults. The playing one keeps your tuning.
                    params={on ? { ...sim, effect: e.name } : { ...sim, effect: e.name, ...ledEffectDefaults(e.name) }}
                    count={24}
                    leds={leds}
                    animate={animate && visible.has(row.key)}
                    every={2}
                    still={ringDots(e.name, 24, look)}
                    size={ring}
                    glow={false}
                  />
                  {on ? (
                    <View style={[styles.tileCheck, { backgroundColor: colors.primary, borderColor: colors.card }]}>
                      <MaterialIcons name="check" size={14} color={colors.primaryForeground} />
                    </View>
                  ) : null}
                </View>
                <Text numberOfLines={1} style={{ color: on ? colors.primary : colors.foreground, fontSize: font.size.sm, fontWeight: on ? font.weight.semibold : font.weight.medium }}>
                  {e.label}
                </Text>
              </Pressable>
            )
          })}
          {/* Keep a short last row's tiles the same width as the rest. */}
          {Array.from({ length: cols - row.effects.length }, (_, k) => <View key={`pad-${k}`} style={styles.tile} />)}
        </View>
      )}
    />
  )
}

/** A palette's colors at t (0..1) for `effect`: under Default, the effect's own. */
function paletteSwatchColor(palette: string, effect: string, look: RingLook): (t: number) => string {
  return paletteId(palette) === 0 ? (t) => defaultColor(effect, look, t) : (t) => paletteColor(palette, t)
}

/** A palette as a gradient strip (the same table the strip samples), `shift` along. */
function PaletteSwatch({ color, shift, on }: { color: (t: number) => string; shift: number; on: boolean }) {
  const colors = useTheme((s) => s.colors)
  return (
    <View style={[styles.paletteSwatch, { borderColor: on ? colors.foreground : colors.border, borderWidth: on ? 2 : 1 }]}>
      {Array.from({ length: 16 }, (_, k) => (
        <View key={k} style={{ flex: 1, backgroundColor: color((k + 0.5) / 16 + shift) }} />
      ))}
    </View>
  )
}

/** The palette in use, as a row that opens the palette sheet (like the effect
 * row). Its swatch flows the way the palette moves on the strip: one palette
 * length per 65536 / (speed × 8) frames, the firmware's phase rate. */
function PaletteRow({ label, color, speed, animate, onPress }: { label: string; color: (t: number) => string; speed: number; animate: boolean; onPress: () => void }) {
  const colors = useTheme((s) => s.colors)
  const shift = (useLedClock(animate, 2) * speed) / 8192
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={tr('Palette, {label}. Browse palettes', { label })}
      style={({ pressed }) => [styles.effectRow, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={styles.rowSwatch}>
        <PaletteSwatch color={color} shift={shift} on={false} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm }}>{tr('Palette')}</Text>
        <Text numberOfLines={1} style={[styles.effectName, { color: colors.foreground }]}>{label}</Text>
      </View>
      <Text style={{ color: colors.primary, fontSize: font.size.md, fontWeight: font.weight.medium }}>{tr('Browse||effects or palettes')}</Text>
      <MaterialIcons name="chevron-right" size={22} color={colors.primary} />
    </Pressable>
  )
}

/** Every palette the table has, as still swatches (68 animated strips would
 * redraw ~1100 views a tick). Default previews `effect`'s own colors. Tapping
 * one applies it right away and the sheet stays open to try another. */
function PaletteGrid({ palettes, value, effect, look, onChange }: { palettes: LedPalette[]; value: string; effect: string; look: RingLook; onChange: (p: string) => void }) {
  const colors = useTheme((s) => s.colors)
  const current = paletteId(value)
  return (
    <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xl }}>
      <View style={styles.paletteGrid}>
        {palettes.map((p, id) => {
          const on = id === current
          return (
            <Pressable
              key={p.name}
              onPress={() => onChange(p.name)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={tr('{label} palette', { label: p.label })}
              style={({ pressed }) => [styles.paletteCell, { opacity: pressed ? 0.7 : 1 }]}
            >
              <PaletteSwatch color={paletteSwatchColor(p.name, effect, look)} shift={0} on={on} />
              <Text numberOfLines={1} style={{ color: on ? colors.foreground : colors.mutedForeground, fontSize: font.size.sm, fontWeight: on ? font.weight.semibold : font.weight.regular }}>
                {p.label}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </ScrollView>
  )
}

// ---- color math (HSV<->hex) for the wheel ----
function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - c
  let r = 0, g = 0, b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
}
function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return [h, max === 0 ? 0 : d / max, max]
}
function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace(/^#/, ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()
}

/**
 * HSV color wheel: hue around the circle, saturation = radius. Picks at full
 * value (V=1) — the global Brightness slider handles dimming. Drag reports live
 * changes via `onChange`; the released value via `onComplete` (so we only push
 * to the board on release, not every move).
 */
function ColorWheel({ size, value, onChange, onComplete }: { size: number; value: string; onChange: (hex: string) => void; onComplete: (hex: string) => void }) {
  const R = size / 2
  const [hr, hg, hb] = hexToRgb(value)
  const [h, s] = rgbToHsv(hr, hg, hb)
  const rad = (h * Math.PI) / 180
  const tx = R + s * R * Math.cos(rad)
  const ty = R + s * R * Math.sin(rad)

  // Static hue wedges (full saturation); a radial white overlay fades them to
  // white at the center for the saturation axis. Memoized so only the thumb
  // re-renders while dragging.
  const wedges = useMemo(() => {
    const arr: { d: string; fill: string }[] = []
    const step = 6
    for (let a = 0; a < 360; a += step) {
      const a0 = (a * Math.PI) / 180
      const a1 = ((a + step + 0.6) * Math.PI) / 180
      const x0 = R + R * Math.cos(a0), y0 = R + R * Math.sin(a0)
      const x1 = R + R * Math.cos(a1), y1 = R + R * Math.sin(a1)
      const [r, g, b] = hsvToRgb((a + step / 2) % 360, 1, 1)
      arr.push({ d: `M${R} ${R} L${x0} ${y0} A${R} ${R} 0 0 1 ${x1} ${y1} Z`, fill: rgbToHex(r, g, b) })
    }
    return arr
  }, [R])

  // Keep the latest callbacks in a ref so the once-created PanResponder always
  // calls the current ones.
  const cb = useRef({ onChange, onComplete })
  cb.current = { onChange, onComplete }
  const pick = useRef((x: number, y: number, done: boolean) => {})
  pick.current = (x, y, done) => {
    const dx = x - R, dy = y - R
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI
    if (deg < 0) deg += 360
    const sat = Math.min(1, Math.hypot(dx, dy) / R)
    const [r, g, b] = hsvToRgb(deg, sat, 1)
    const hex = rgbToHex(r, g, b)
    done ? cb.current.onComplete(hex) : cb.current.onChange(hex)
  }

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      // Don't hand the gesture back to the enclosing ScrollView when it tries to
      // scroll — keep dragging the wheel instead of scrolling the page.
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => { useScrollLock.getState().lock(); pick.current(e.nativeEvent.locationX, e.nativeEvent.locationY, false) },
      onPanResponderMove: (e) => pick.current(e.nativeEvent.locationX, e.nativeEvent.locationY, false),
      onPanResponderRelease: (e) => { useScrollLock.getState().unlock(); pick.current(e.nativeEvent.locationX, e.nativeEvent.locationY, true) },
      onPanResponderTerminate: () => useScrollLock.getState().unlock(),
    })
  ).current

  return (
    <View {...pan.panHandlers} style={{ width: size, height: size }}>
      <View pointerEvents="none">
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id="sat" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#fff" stopOpacity={1} />
              <Stop offset="100%" stopColor="#fff" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <G>
            {wedges.map((w, i) => (
              <Path key={i} d={w.d} fill={w.fill} />
            ))}
          </G>
          <Circle cx={R} cy={R} r={R} fill="url(#sat)" />
          {/* selection thumb */}
          <Circle cx={tx} cy={ty} r={11} fill={value} stroke="#fff" strokeWidth={3} />
          <Circle cx={tx} cy={ty} r={12.5} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth={1} />
        </Svg>
      </View>
    </View>
  )
}

// A compact tappable row (label · swatch · hex) that opens a bottom-sheet
// overlay with the wheel, presets, and hex input — so the wheel only takes up
// space when you're actually picking a color.
function ColorField({ label, value, onChange, onCommit }: { label: string; value: string; onChange: (hex: string) => void; onCommit: (hex: string) => void }) {
  const colors = useTheme((s) => s.colors)
  const scrollLocked = useScrollLock((s) => s.locked)
  const scrollRef = useRef<ScrollViewInstance>(null)
  const hexFocused = useRef(false)
  const [open, setOpen] = useState(false)
  const [hex, setHex] = useState(value.replace(/^#/, ''))
  useEffect(() => setHex(value.replace(/^#/, '')), [value])

  const commitHex = () => {
    if (HEX_RE.test(hex)) onCommit(`#${hex.replace(/^#/, '')}`)
    else setHex(value.replace(/^#/, ''))
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.colorTrigger, { borderColor: colors.border, backgroundColor: colors.inputBackground }]}
      >
        <Text style={{ flexShrink: 1, color: colors.foreground, fontWeight: font.weight.medium }}>{label}</Text>
        <View style={styles.colorValue}>
          <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm, fontVariant: ['tabular-nums'] }}>{value.toUpperCase()}</Text>
          <View style={[styles.colorPreview, { backgroundColor: value, borderColor: colors.border }]} />
          <MaterialIcons name="chevron-right" size={20} color={colors.mutedForeground} />
        </View>
      </Pressable>

      {/* 'fit', not 'page': the wheel's capture-phase pan would fight UIKit's sheet swipe. */}
      <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
        <ScrollView
          ref={scrollRef}
          scrollEnabled={!scrollLocked}
          keyboardShouldPersistTaps="handled"
          // The keyboard shrinks the sheet; keep the focused hex field (last row) in view.
          onLayout={() => { if (hexFocused.current) scrollRef.current?.scrollToEnd() }}
          contentContainerStyle={styles.colorSheetBody}
        >
          <View style={styles.wheelWrap}>
            <ColorWheel size={WHEEL_SIZE} value={value} onChange={onChange} onComplete={onCommit} />
          </View>

          <Text style={[styles.presetLabel, { color: colors.mutedForeground }]}>{tr('Presets')}</Text>
          <View style={styles.swatches}>
            {SWATCHES.map((c) => {
              const active = c.toUpperCase() === value.toUpperCase()
              return <Pressable key={c} onPress={() => onCommit(c)} style={[styles.swatch, { backgroundColor: c, borderColor: active ? colors.foreground : colors.border, borderWidth: active ? 3 : 1 }]} />
            })}
          </View>

          <View style={[styles.hexRow, { borderColor: colors.border, backgroundColor: colors.inputBackground }]}>
            <Text style={{ color: colors.mutedForeground, fontSize: font.size.md }}>#</Text>
            <TextInput
              value={hex}
              onChangeText={(t) => setHex(t.replace(/[^0-9a-fA-F]/g, '').slice(0, 6))}
              onFocus={() => { hexFocused.current = true }}
              onBlur={() => { hexFocused.current = false; commitHex() }}
              onSubmitEditing={commitHex}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="RRGGBB"
              placeholderTextColor={colors.mutedForeground}
              style={{ flex: 1, color: colors.foreground, fontSize: font.size.md, letterSpacing: 1 }}
            />
          </View>
        </ScrollView>
      </Sheet>
    </>
  )
}

/** Show a 0..255 brightness as a friendly 0..100%. The slider still works in
 * raw 0..255 (what the firmware stores); only the readout is a percentage. */
const asPercent255 = (v: number) => `${Math.round((v / 255) * 100)}%`

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  onChange,
  onComplete,
  format,
}: {
  label: string
  value: number
  min: number
  max: number
  /** Snap to multiples of this (default 1). */
  step?: number
  onChange: (v: number) => void
  onComplete: (v: number) => void
  /** Format the numeric readout (e.g. brightness as %). Default: rounded value. */
  format?: (v: number) => string
}) {
  const colors = useTheme((s) => s.colors)
  return (
    <View>
      <View style={styles.sliderLabelRow}>
        <Text style={{ color: colors.foreground, fontWeight: font.weight.medium }}>{label}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: font.size.sm, fontFamily: font.family.mono }}>
          {format ? format(value) : Math.round(value)}
        </Text>
      </View>
      <Slider value={value} min={min} max={max} step={step} onChange={onChange} onComplete={onComplete} />
    </View>
  )
}


const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: spacing.md },
  heroCaption: { alignItems: 'center', gap: 2 },
  heroTitle: { fontSize: font.size.xl, fontFamily: font.family.display },
  power: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: font.size.sm, fontWeight: font.weight.medium, marginBottom: spacing.sm },
  hint: { fontSize: font.size.sm },
  effectRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  effectName: { fontSize: font.size.lg, fontFamily: font.family.displaySemi },
  tile: { flex: 1, alignItems: 'center', gap: spacing.xs },
  tileRing: { borderWidth: 2, padding: 3 },
  tileCheck: { position: 'absolute', top: 2, right: 2, width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  galleryRow: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.lg },
  groupTitle: { fontSize: font.size.sm, fontWeight: font.weight.semibold, letterSpacing: 0.6, textTransform: 'uppercase', marginTop: spacing.sm, marginBottom: spacing.md, marginLeft: spacing.xs },
  paletteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  paletteCell: { flexBasis: '22%', flexGrow: 1, gap: 4, alignItems: 'center', minHeight: 44 },
  paletteSwatch: { alignSelf: 'stretch', height: 28, borderRadius: radius.pill, overflow: 'hidden', flexDirection: 'row' },
  rowSwatch: { width: 56 },
  numInput: { borderRadius: radius.md, borderWidth: 1, paddingHorizontal: spacing.md, minHeight: 40, width: 90, textAlign: 'center', fontSize: font.size.md },
  hookRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
  colorValue: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  colorPreview: { width: 24, height: 24, borderRadius: 12, borderWidth: 1 },
  colorTrigger: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: radius.md, borderWidth: 1, paddingLeft: spacing.md, paddingRight: spacing.sm, paddingVertical: spacing.sm, minHeight: 50 },
  colorSheetBody: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  wheelWrap: { alignItems: 'center', marginTop: spacing.md, marginBottom: spacing.lg },
  presetLabel: { fontSize: font.size.xs, fontWeight: font.weight.medium, marginBottom: spacing.sm, textTransform: 'uppercase', letterSpacing: 0.5 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatch: { width: 44, height: 44, borderRadius: 22 },
  hexRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.md, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: spacing.md, minHeight: 44 },
  sliderLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.xs },
  stripLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.lg, borderWidth: 1 },
})
