import React, {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react'
import {useColorScheme} from 'react-native'
import Storage from '@react-native-async-storage/async-storage'

export const fonts={regular:'Pretendard-Regular',medium:'Pretendard-Medium',bold:'Pretendard-Bold'}

// Shirone's nine style families, adapted to native surfaces using OKLCH.
// Shifts are in degrees. The accent lightness is independent of the chosen hue.
export const palettes = {
  tonalSpot:  { label: '기본', shift: 0, secondary: 0, chroma: 0.095, wash: 0.038, neutral: 0.016 },
  vibrant:    { label: '선명한 색', shift: 0, secondary: 18, chroma: 0.215, wash: 0.068, neutral: 0.022 },
  content:    { label: '차분한 색', shift: 0, secondary: 48, chroma: 0.075, wash: 0.032, neutral: 0.01 },
  expressive: { label: '대비색', shift: 120, secondary: 28, chroma: 0.14, wash: 0.06, neutral: 0.016 },
  rainbow:    { label: '무지개', shift: 0, secondary: 90, chroma: 0.17, wash: 0.06, neutral: 0 },
  fruitSalad: { label: '과일빛', shift: -50, secondary: 0, chroma: 0.135, wash: 0.055, neutral: 0.02 },
  monochrome: { label: '흑백', shift: 0, secondary: 0, chroma: 0, wash: 0, neutral: 0 },
  neutral:    { label: '중성색', shift: 0, secondary: 0, chroma: 0.035, wash: 0.013, neutral: 0.004 },
  fidelity:   { label: '원색', shift: 0, secondary: 180, chroma: 0.15, wash: 0.042, neutral: 0.012 },
} as const

export type PaletteStyle = keyof typeof palettes
export type Options = {
  mode: 'light' | 'dark' | 'system'
  grid: boolean
  banner: boolean
  hue: number
  style: PaletteStyle
  reduceMotion: boolean
}
export const defaults: Options = {
  mode:'system', grid:false, banner:true, hue:266, style:'tonalSpot', reduceMotion:false,
}
const storageKey = 'appearance-v1'
const Settings = createContext({
  options:defaults, save:(_patch:Partial<Options>)=>{}, reset:()=>{}, storageError:false,
})

function normalize(value: Partial<Options>): Options {
  return {
    mode: value.mode === 'dark' || value.mode === 'light' ? value.mode : 'system',
    style: value.style && Object.prototype.hasOwnProperty.call(palettes, value.style) ? value.style : defaults.style,
    hue: typeof value.hue === 'number' && Number.isFinite(value.hue)
      ? Math.min(360, Math.max(0, Math.round(value.hue))) : defaults.hue,
    grid: value.grid === true, banner: value.banner !== false, reduceMotion: value.reduceMotion === true,
  }
}

export function Preferences({children}:React.PropsWithChildren) {
  const [options, set] = useState(defaults)
  const [ready, setReady] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const edits = useRef<Partial<Options>>({})
  const save = useCallback((patch: Partial<Options>) => {
    edits.current = {...edits.current, ...patch}
    set(previous => normalize({...previous, ...patch}))
  }, [])
  const reset = useCallback(() => save(defaults), [save])
  useEffect(() => {
    let active = true
    Storage.getItem(storageKey).then(raw => {
      if (active && raw) set(normalize({...JSON.parse(raw), ...edits.current}))
    }).catch(() => { if (active) setStorageError(true) })
      .finally(() => { if (active) setReady(true) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (!ready || !Object.keys(edits.current).length) return
    let active = true
    Storage.setItem(storageKey, JSON.stringify(options))
      .then(() => { if (active) setStorageError(false) })
      .catch(() => { if (active) setStorageError(true) })
    return () => { active = false }
  }, [options, ready])
  return <Settings.Provider value={{options,save,reset,storageError}}>{children}</Settings.Provider>
}
export const useSettings=()=>useContext(Settings)

// Convert to sRGB while reducing chroma for colors outside the phone's gamut.
export function colorAt(hue: number, lightness: number, chroma: number) {
  const angle = hue * Math.PI / 180
  const x = Math.cos(angle), y = Math.sin(angle)
  for (;;) {
    const a = x * chroma, b = y * chroma
    const l = (lightness + 0.3963377774*a + 0.2158037573*b) ** 3
    const m = (lightness - 0.1055613458*a - 0.0638541728*b) ** 3
    const s = (lightness - 0.0894841775*a - 1.291485548*b) ** 3
    const rgb = [
      4.0767416621*l - 3.3077115913*m + 0.2309699292*s,
      -1.2684380046*l + 2.6097574011*m - 0.3413193965*s,
      -0.0041960863*l - 0.7034186147*m + 1.707614701*s,
    ]
    if (chroma > 0.001 && rgb.some(channel => channel < 0 || channel > 1)) {
      chroma *= 0.86
      continue
    }
    return '#' + rgb.map(channel => {
      const v = Math.max(0, Math.min(1, channel))
      const srgb = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1/2.4) - 0.055
      return Math.round(255 * srgb).toString(16).padStart(2, '0')
    }).join('')
  }
}

export function colorsFor(style: PaletteStyle, hue: number, dark: boolean) {
  const p = palettes[style]
  const standard = style === defaults.style && hue === defaults.hue
  const accent = standard ? dark ? '#B2C7FA' : '#405D98'
    : colorAt(hue + p.shift, dark ? 0.83 : 0.46, p.chroma)
  const tint = colorAt(hue + p.secondary, dark ? 0.32 : 0.935, p.wash)
  const neutral = (lightness: number, original: string) =>
    standard ? original : colorAt(hue, lightness, p.neutral)
  return dark ? {
    dark, accent, tint, bg:neutral(0.195,'#11141D'), surface:neutral(0.245,'#1C202B'),
    soft:neutral(0.296,'#272D3C'), text:neutral(0.96,'#EFF1FC'), muted:neutral(0.804,'#B9C1D5'),
    faint:neutral(0.695,'#949DB3'), line:neutral(0.345,'#31384A'), danger:'#FFB5B1',
  } : {
    dark, accent, tint, bg:neutral(0.968,'#F3F5FC'), surface:'#FFFFFF',
    soft:neutral(0.95,'#EBEFF8'), text:neutral(0.25,'#1B2232'), muted:neutral(0.487,'#536079'),
    faint:neutral(0.55,'#69758D'), line:neutral(0.912,'#DFE4F0'), danger:'#AE3341',
  }
}

export function usePalette(){
  const {options:{mode,hue,style}}=useSettings()
  const os=useColorScheme()
  const dark=mode==='system'?os==='dark':mode==='dark'
  return useMemo(() => colorsFor(style, hue, dark), [style, hue, dark])
}
