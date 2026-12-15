import React, { useRef, useState } from 'react'
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { Check, Grid2X2, List, Minus, Monitor, Moon, Plus, RotateCcw, Sun } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { colorAt, colorsFor, defaults, fonts, palettes, usePalette, useSettings } from './theme'
import type { Options, PaletteStyle } from './theme'
import { Action, css, IconButton } from './ui'

const styles = Object.keys(palettes) as PaletteStyle[]
const stops = Array.from({ length: 25 }, (_, index) => colorAt(index * 15, 0.74, 0.15))
const modes = [
  { value: 'system', label: '시스템', icon: Monitor },
  { value: 'light', label: '라이트', icon: Sun },
  { value: 'dark', label: '다크', icon: Moon },
] as const
const layouts = [
  { value: 'list', label: '목록', icon: List },
  { value: 'grid', label: '격자', icon: Grid2X2 },
] as const

function Segments<T extends string>({ items, selected, onChange }: {
  items: readonly { value: T; label: string; icon: LucideIcon }[]
  selected: T
  onChange: (choice: T) => void
}) {
  const c = usePalette()
  return (
    <View style={[s.segments, { backgroundColor: c.soft }]}>
      {items.map(({ value, label, icon: Icon }) => {
        const active = selected === value
        const color = active ? c.accent : c.muted
        return <Pressable key={value} accessibilityRole="radio" accessibilityLabel={label}
          accessibilityState={{ checked: active }} onPress={() => onChange(value)}
          style={({ pressed }) => [
            s.segment, { backgroundColor: active ? c.surface : 'transparent', opacity: pressed ? 0.65 : 1 },
          ]}>
          <Icon size={20} color={color} strokeWidth={1.8} />
          <Text style={[s.option, { color }]}>{label}</Text>
        </Pressable>
      })}
    </View>
  )
}

function Toggle({ title, enabled, onChange }: { title: string; enabled: boolean; onChange: () => void }) {
  const c = usePalette()
  return (
    <Pressable onPress={onChange} accessibilityRole="switch" accessibilityLabel={title}
      accessibilityState={{ checked: enabled }}
      style={({ pressed }) => [s.row, { minHeight: 56, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={[s.label, css.flex, { color: c.text }]}>{title}</Text>
      <Switch accessible={false} pointerEvents="none" value={enabled} trackColor={{ true: c.accent, false: c.line }} />
    </Pressable>
  )
}

function HueControl() {
  const c = usePalette()
  const { options, save } = useSettings()
  const [width, setWidth] = useState(0)
  const [preview, setPreview] = useState<number | null>(null)
  const drag = useRef<number | null>(null)
  const hue = preview ?? options.hue
  const range = Math.max(1, width - 24)
  const adjust = (step: number) => save({ hue: Math.min(360, Math.max(0, hue + step)) })
  function move(event: GestureResponderEvent) {
    if (!width) return
    const position = Math.min(1, Math.max(0, (event.nativeEvent.locationX - 12) / range))
    drag.current = Math.round(position * 360)
    setPreview(drag.current)
  }
  function finish() {
    if (drag.current !== null) save({ hue: drag.current })
    drag.current = null
    setPreview(null)
  }
  return <>
    <View style={s.row}>
      <Text style={[s.label, css.flex, { color: c.text }]}>테마 색상</Text>
      <View style={[s.dot, { backgroundColor: colorAt(hue, c.dark ? 0.82 : 0.55, 0.135) }]} />
      <Text style={[s.option, { color: c.muted, fontVariant: ['tabular-nums'] }]}>{hue}°</Text>
    </View>
    <View style={s.row}>
      <IconButton icon={Minus} color={c.muted} label="색조 1도 낮추기" onPress={() => adjust(-1)} />
      <View style={s.track} accessible accessibilityRole="adjustable" accessibilityLabel="색조"
        accessibilityValue={{ min: 0, max: 360, now: hue, text: hue + '도' }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => adjust(nativeEvent.actionName === 'increment' ? 1 : -1)}
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true} onResponderGrant={move} onResponderMove={move}
        onResponderRelease={finish} onResponderTerminate={finish} onResponderTerminationRequest={() => false}>
        <View pointerEvents="none" style={{ paddingHorizontal: 12 }}>
          <Svg width="100%" height={12}>
            <Defs>
              <LinearGradient id="hueStrip" x1="0%" y1="0%" x2="100%" y2="0%">
                {stops.map((color, index) => <Stop key={index} offset={index / 24} stopColor={color} />)}
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width="100%" height={12} rx={6} fill="url(#hueStrip)" />
          </Svg>
        </View>
        <View pointerEvents="none" style={[s.thumb, {
          left: range * hue / 360, borderColor: c.surface, backgroundColor: colorAt(hue, 0.65, 0.15),
        }]} />
      </View>
      <IconButton icon={Plus} color={c.muted} label="색조 1도 높이기" onPress={() => adjust(1)} />
    </View>
    <View style={s.choices}>
      {[0, 3, 6].map(start => (
        <View key={start} style={s.row}>
          {styles.slice(start, start + 3).map(key => {
            const selected = key === options.style
            const sample = colorsFor(key, hue, c.dark)
            const label = palettes[key].label
            return <Pressable key={key} accessibilityRole="radio" accessibilityLabel={label}
              accessibilityState={{ checked: selected }} onPress={() => save({ style: key })}
              style={({ pressed }) => [s.swatch, {
                opacity: pressed ? 0.7 : 1, borderColor: selected ? c.accent : 'transparent',
                backgroundColor: sample.bg,
              }]}>
              <View style={[s.sample, { backgroundColor: sample.tint }]}>
                <View style={[s.check, { backgroundColor: sample.accent }]}>
                  {selected && <Check size={16} strokeWidth={2.4} color={sample.surface} />}
                </View>
              </View>
              <Text style={[s.option, { color: selected ? c.accent : c.text }]}>{label}</Text>
            </Pressable>
          })}
        </View>
      ))}
    </View>
    {options.style === 'monochrome' && <Text style={[css.note, { color: c.muted }]}>
      흑백에서는 선택한 색조가 다른 배색으로 바꿀 때 적용돼요.
    </Text>}
  </>
}

export default function Appearance() {
  const c = usePalette()
  const { options, save, reset, storageError } = useSettings()
  const standard = (Object.keys(defaults) as (keyof Options)[]).every(key => options[key] === defaults[key])
  const section = [s.section, { backgroundColor: c.surface }]
  const heading = [s.label, { color: c.text }]
  return (
    <View style={s.page}>
      <View style={section}>
        <Text style={heading} accessibilityRole="header">화면 모드</Text>
        <Segments items={modes} selected={options.mode} onChange={mode => save({ mode })} />
      </View>
      <View style={section}>
        <HueControl />
      </View>
      <View style={section}>
        <Text style={heading} accessibilityRole="header">글 배치</Text>
        <Segments items={layouts} selected={options.grid ? 'grid' : 'list'}
          onChange={layout => save({ grid: layout === 'grid' })} />
        <View>
          <Toggle title="홈 배너 표시" enabled={options.banner} onChange={() => save({ banner: !options.banner })} />
          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }} />
          <Toggle title="동작 줄이기" enabled={options.reduceMotion}
            onChange={() => save({ reduceMotion: !options.reduceMotion })} />
        </View>
      </View>
      {storageError && <Text style={[css.note, { color: c.danger }]} accessibilityRole="alert">
        기기 저장소에 접근할 수 없어요. 앱을 다시 열면 설정이 바뀔 수 있어요.
      </Text>}
      <Action icon={RotateCcw} label="화면 설정 초기화" disabled={standard && !storageError} onPress={reset} />
    </View>
  )
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40, gap: 16 },
  section: { padding: 16, gap: 12, borderRadius: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  segments: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: 16 },
  segment: { flex: 1, minHeight: 52, paddingVertical: 8, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 4 },
  label: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 24 },
  option: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  track: { flex: 1, height: 44, justifyContent: 'center' },
  thumb: { position: 'absolute', top: 10, width: 24, height: 24, borderRadius: 12, borderWidth: 3 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  choices: { gap: 8 },
  swatch: { flex: 1, borderRadius: 12, paddingVertical: 8, gap: 4, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  sample: { width: 44, height: 24, borderRadius: 12, justifyContent: 'center' },
  check: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
})
