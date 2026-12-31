import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, PanResponder, Pressable, StyleSheet, Switch, Text, View, type ViewStyle } from 'react-native'
import { MaterialIcons } from '@expo/vector-icons'
import { Sheet } from './Sheet'
import { useTheme } from '../stores/useTheme'
import { useScrollLock } from '../stores/useScrollLock'
import { radius, spacing, font } from '../theme'
import { tr } from '../i18n'

type Variant = 'primary' | 'secondary' | 'destructive' | 'ghost'

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
  flex,
}: {
  title?: string
  onPress?: () => void
  variant?: Variant
  icon?: keyof typeof MaterialIcons.glyphMap
  disabled?: boolean
  loading?: boolean
  style?: ViewStyle
  flex?: boolean
}) {
  const colors = useTheme((s) => s.colors)
  // Destructive is an outlined ember, not a filled red block — "stop" should
  // read as a boundary, not a rival call-to-action next to the sand primary.
  const bg =
    variant === 'primary' ? colors.primary
    : variant === 'secondary' ? colors.cardElevated
    : 'transparent'
  const fg =
    variant === 'primary' ? colors.primaryForeground
    : variant === 'destructive' ? colors.destructive
    : colors.foreground
  const isDisabled = disabled || loading

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1 },
        variant === 'ghost' && { borderWidth: 1, borderColor: colors.border },
        variant === 'destructive' && { borderWidth: 1.5, borderColor: colors.destructive },
        flex ? { flex: 1 } : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <View style={styles.btnInner}>
          {icon && <MaterialIcons name={icon} size={18} color={fg} />}
          {title ? <Text style={[styles.btnText, { color: fg }]}>{title}</Text> : null}
        </View>
      )}
    </Pressable>
  )
}

export function IconButton({
  icon,
  onPress,
  color,
  size = 24,
  disabled,
  label,
}: {
  icon: keyof typeof MaterialIcons.glyphMap
  onPress?: () => void
  color?: string
  size?: number
  disabled?: boolean
  /** VoiceOver/TalkBack name — icon-only buttons are invisible without one. */
  label?: string
}) {
  const colors = useTheme((s) => s.colors)
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={label ?? icon.replace(/-/g, ' ')}
      style={({ pressed }) => ({ opacity: disabled ? 0.4 : pressed ? 0.6 : 1, padding: 4 })}
    >
      <MaterialIcons name={icon} size={size} color={color ?? colors.foreground} />
    </Pressable>
  )
}

/** Themed Switch — the stock iOS green fights the sand palette. Use this for
 * every on/off setting instead of a bare `Switch`. */
export function Toggle({
  value,
  onValueChange,
  disabled,
}: {
  value: boolean
  onValueChange: (v: boolean) => void
  disabled?: boolean
}) {
  const colors = useTheme((s) => s.colors)
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      trackColor={{ false: colors.cardElevated, true: colors.primary }}
      ios_backgroundColor={colors.cardElevated}
      // White thumb on both platforms/tracks — the switch-knob convention.
      thumbColor="#FFFFFF"
    />
  )
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const colors = useTheme((s) => s.colors)
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }, style]}>{children}</View>
}

/** Card section label: small spaced uppercase, so the card's CONTENT (not its
 * heading) carries the visual weight. */
export function CardTitle({ children }: { children: React.ReactNode }) {
  const colors = useTheme((s) => s.colors)
  return <Text style={[styles.cardTitleText, { color: colors.mutedForeground }]}>{children}</Text>
}

/** Inline segmented choice (a pill of 2–4 options). Safe inside a sheet, unlike
 * `Select`. `fill` stretches it across the row, segments sharing the width. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  fill,
}: {
  value: T
  /** `dot`: a red dot after the label (the colour it's drawn in: the nav theme's notification red). */
  options: { value: T; label: string; dot?: string }[]
  onChange: (v: T) => void
  fill?: boolean
}) {
  const colors = useTheme((s) => s.colors)
  return (
    <View style={[styles.segments, { borderColor: colors.border }]}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.dot ? tr('{label}, new', { label: o.label }) : undefined}
            style={[styles.segment, fill && styles.segmentFill, on && { backgroundColor: colors.primary }]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              style={{ flexShrink: 1, color: on ? colors.primaryForeground : colors.foreground, fontSize: font.size.sm, fontWeight: on ? font.weight.semibold : font.weight.regular }}
            >
              {o.label}
            </Text>
            {o.dot ? <View style={[styles.segmentDot, { backgroundColor: o.dot }]} /> : null}
          </Pressable>
        )
      })}
    </View>
  )
}

/** A dropdown select styled like an input; opens a sheet of options. */
export function Select<T extends string>({
  value,
  options,
  onChange,
  placeholder,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  placeholder?: string
}) {
  const colors = useTheme((s) => s.colors)
  const [open, setOpen] = useState(false)
  const current = options.find((o) => o.value === value)
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.select, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}
      >
        <Text style={{ color: current ? colors.foreground : colors.mutedForeground, fontSize: font.size.md, flex: 1 }} numberOfLines={2}>
          {current?.label ?? placeholder ?? tr('Select')}
        </Text>
        <MaterialIcons name="expand-more" size={22} color={colors.mutedForeground} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <FlatList
          data={options}
          keyExtractor={(o) => o.value}
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xl }}
          renderItem={({ item }) => {
            const active = item.value === value
            return (
              <Pressable
                onPress={() => {
                  onChange(item.value)
                  setOpen(false)
                }}
                style={[styles.selectOption, { borderBottomColor: colors.border }]}
              >
                <Text style={{ flexShrink: 1, color: active ? colors.primary : colors.foreground, fontSize: font.size.md, fontWeight: active ? font.weight.semibold : font.weight.regular }}>
                  {item.label}
                </Text>
                {active ? <MaterialIcons name="check" size={20} color={colors.primary} /> : null}
              </Pressable>
            )
          }}
        />
      </Sheet>
    </>
  )
}

/**
 * Touch-draggable slider. Reports continuous changes via `onChange` (for live
 * visuals) and the released value via `onComplete` (use that to fire the board
 * command, so we don't spam the firmware mid-drag). No native deps — the track's
 * screen-left is derived from the grant event's pageX/locationX.
 */
export function Slider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  onComplete,
  disabled,
  trackColor,
}: {
  value: number
  min?: number
  max?: number
  step?: number
  onChange?: (v: number) => void
  onComplete?: (v: number) => void
  disabled?: boolean
  trackColor?: string
}) {
  const colors = useTheme((s) => s.colors)
  const widthRef = useRef(0)
  const leftRef = useRef(0)
  const [drag, setDrag] = useState<number | null>(null)
  // After release, keep showing the chosen value for a beat so the thumb doesn't
  // snap back to a stale `value` prop before the board's status poll catches up.
  const holdRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (holdRef.current) clearTimeout(holdRef.current) }, [])
  const display = drag ?? value
  const frac = max > min ? (Math.max(min, Math.min(max, display)) - min) / (max - min) : 0

  const quantize = (v: number) => {
    const stepped = Math.round((v - min) / step) * step + min
    return Math.max(min, Math.min(max, stepped))
  }
  const fromX = (x: number) => {
    const w = widthRef.current || 1
    return quantize(min + Math.max(0, Math.min(1, x / w)) * (max - min))
  }
  // The PanResponder below is created ONCE, so its handlers must read the
  // current props through this ref — capturing them directly froze the first
  // render's callbacks, which kept sending to the first table after switching.
  const latest = useRef({ fromX, onChange, onComplete, disabled })
  latest.current = { fromX, onChange, onComplete, disabled }

  const pan = useRef(
    PanResponder.create({
      // Claim the gesture in the CAPTURE phase (both start and move) so a parent
      // ScrollView never gets to scroll while you drag — without the *Capture
      // variants, iOS's ScrollView still scrolls at the same time as the slide.
      // (Matches the LED ColorWheel, which is inside a ScrollView and works.)
      onStartShouldSetPanResponder: () => !latest.current.disabled,
      onStartShouldSetPanResponderCapture: () => !latest.current.disabled,
      onMoveShouldSetPanResponder: () => !latest.current.disabled,
      onMoveShouldSetPanResponderCapture: () => !latest.current.disabled,
      // Once dragging, don't hand the gesture back to the ScrollView.
      onPanResponderTerminationRequest: () => false,
      // Android: keep the native ScrollView from becoming the responder mid-drag.
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        // Freeze the enclosing ScrollView so it can't scroll while we drag.
        useScrollLock.getState().lock()
        if (holdRef.current) { clearTimeout(holdRef.current); holdRef.current = null }
        leftRef.current = e.nativeEvent.pageX - e.nativeEvent.locationX
        const v = latest.current.fromX(e.nativeEvent.locationX)
        setDrag(v)
        latest.current.onChange?.(v)
      },
      onPanResponderMove: (e) => {
        const v = latest.current.fromX(e.nativeEvent.pageX - leftRef.current)
        setDrag(v)
        latest.current.onChange?.(v)
      },
      onPanResponderRelease: (e) => {
        useScrollLock.getState().unlock()
        const v = latest.current.fromX(e.nativeEvent.pageX - leftRef.current)
        latest.current.onComplete?.(v)
        // Hold the released value briefly, then fall back to the live `value` prop
        // (which the board's poll should have caught up to by then).
        if (holdRef.current) clearTimeout(holdRef.current)
        holdRef.current = setTimeout(() => setDrag(null), 1200)
      },
      onPanResponderTerminate: () => {
        useScrollLock.getState().unlock()
        if (holdRef.current) { clearTimeout(holdRef.current); holdRef.current = null }
        setDrag(null)
      },
    })
  ).current

  const fill = trackColor ?? colors.primary

  return (
    <View
      {...pan.panHandlers}
      onLayout={(e) => (widthRef.current = e.nativeEvent.layout.width)}
      style={[styles.sliderHit, { opacity: disabled ? 0.5 : 1 }]}
    >
      {/* pointerEvents="none" so the track/thumb never become the touch target —
          otherwise the grant event's locationX is measured relative to the tapped
          child (e.g. the thumb), snapping the value to the wrong spot. */}
      <View pointerEvents="none" style={[styles.sliderTrack, { backgroundColor: colors.cardElevated }]}>
        <View style={[styles.sliderFill, { width: `${frac * 100}%`, backgroundColor: fill }]} />
      </View>
      <View pointerEvents="none" style={[styles.sliderThumb, { left: `${frac * 100}%`, backgroundColor: fill, borderColor: colors.background }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  btn: {
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
  },
  btnInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  btnText: { fontSize: font.size.md, fontWeight: font.weight.semibold, flexShrink: 1, textAlign: 'center' },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  cardTitleText: {
    fontSize: 11,
    fontWeight: font.weight.bold,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginBottom: spacing.md,
  },
  segments: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.pill, overflow: 'hidden' },
  segment: { flexDirection: 'row', minWidth: 48, minHeight: 36, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center' },
  segmentFill: { flex: 1, minWidth: 0, paddingHorizontal: spacing.xs },
  segmentDot: { width: 8, height: 8, borderRadius: 4, marginLeft: 6 },
  select: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, minHeight: 48 },
  selectOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.md, borderBottomWidth: 1 },
  sliderHit: { height: 36, justifyContent: 'center' },
  sliderTrack: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  sliderFill: { height: '100%', borderRadius: radius.pill },
  sliderThumb: { position: 'absolute', width: 22, height: 22, borderRadius: 11, borderWidth: 2, marginLeft: -11 },
})
