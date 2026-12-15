import React, { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import type { TextInputProps } from 'react-native'
import type { LucideIcon } from 'lucide-react-native'
import { fonts, usePalette } from '../theme'

type ActionProps = {
  label: string
  onPress: () => void
  icon?: LucideIcon
  iconOnly?: boolean
  tone?: 'primary' | 'soft' | 'plain' | 'danger'
  disabled?: boolean
  loading?: boolean
  fill?: boolean
  hint?: string
}

export function Action({ label, icon: Icon, onPress, iconOnly, disabled, loading, fill, tone = 'plain', hint }: ActionProps) {
  const c = usePalette()
  const color = tone === 'primary' ? c.bg : tone === 'danger' ? c.danger : tone === 'soft' ? c.text : c.accent
  const backgroundColor = tone === 'primary' ? c.accent : tone === 'soft' ? c.soft : 'transparent'
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading} onPress={onPress}
      style={({ pressed }) => [styles.action, {
        backgroundColor, opacity: disabled ? 0.45 : pressed ? 0.65 : 1,
        paddingHorizontal: iconOnly ? 0 : 12,
      }, fill && { flex: 1 }]}>
      {loading ? <ActivityIndicator color={color} /> : Icon && <Icon color={color} size={20} strokeWidth={1.8} />}
      {!iconOnly && <Text style={[styles.label, { color, flexShrink: 1 }]}>{label}</Text>}
    </Pressable>
  )
}

type FieldProps = TextInputProps & {
  label: string
  plain?: boolean
  height?: number
}

export function Field({ label, plain, height, style, onBlur, onFocus, ...props }: FieldProps) {
  const c = usePalette()
  const [focused, setFocused] = useState(false)
  return (
    <View style={{ gap: 8 }}>
      {!plain && <Text style={[styles.label, { color: c.text }]}>{label}</Text>}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.faint}
        selectionColor={c.accent}
        keyboardAppearance={c.dark ? 'dark' : 'light'}
        textAlignVertical={props.multiline ? 'top' : 'center'}
        onFocus={event => { setFocused(true); onFocus?.(event) }}
        onBlur={event => { setFocused(false); onBlur?.(event) }}
        {...props}
        style={[
          styles.input,
          { color: c.text, backgroundColor: c.surface, borderColor: focused ? c.accent : c.line },
          height ? { minHeight: height } : null, style,
        ]}
      />
    </View>
  )
}

export const styles = StyleSheet.create({
  action: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    minWidth: 44, minHeight: 44, paddingVertical: 8, borderRadius: 12,
  },
  input: {
    fontFamily: fonts.regular, fontSize: 16, lineHeight: 24, minHeight: 48,
    paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, borderWidth: 1,
  },
  label: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 24 },
  note: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22 },
  title: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 28 },
  headline: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 36, letterSpacing: -0.24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8,
    width: '100%', alignSelf: 'center', maxWidth: 760,
  },
  page: { width: '100%', alignSelf: 'center', maxWidth: 760, padding: 20, paddingBottom: 48, gap: 20 },
  entry: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  centered: { alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16 },
})
