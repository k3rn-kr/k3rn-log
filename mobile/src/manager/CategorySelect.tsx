import React, {useMemo, useState} from 'react'
import {
  Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native'
import {Check, ChevronDown, Plus, X} from 'lucide-react-native'
import {usePalette, useSettings} from '../theme'
import {Action, Field, styles as s} from './controls'
import {categoryOptions, type Owner} from './model'

type Props = {
  owner: Owner
  value: string
  disabled: boolean
  onChange: (value: string) => void
}

export default function CategorySelect({owner, value, disabled, onChange}: Props) {
  const c = usePalette()
  const {options} = useSettings()
  const [step, setStep] = useState<'list' | 'custom' | null>(null)
  const [draft, setDraft] = useState('')
  const selected = value.trim()
  const names = useMemo(() => ['', ...categoryOptions(owner, selected)], [owner, selected])
  function close() {
    Keyboard.dismiss()
    setStep(null)
    setDraft('')
  }
  function pick(name: string) {
    onChange(name)
    close()
  }
  function confirm() {
    if (draft.trim()) pick(draft.trim())
  }
  return (
    <View style={{gap: 8}}>
      <Text style={[s.label, {color: c.text}]}>카테고리</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={'카테고리, ' + (selected || '미분류')}
        accessibilityState={{expanded: step !== null, disabled}} disabled={disabled}
        onPress={() => { Keyboard.dismiss(); setStep('list') }}
        style={({pressed}) => [s.row, s.input, {borderColor: c.line, backgroundColor: pressed ? c.soft : c.surface}]}>
        <Text style={[s.label, {flex: 1, color: selected ? c.text : c.muted}]}>{selected || '미분류'}</Text>
        <ChevronDown color={c.muted} size={20}/>
      </Pressable>
      <Modal transparent visible={step !== null} animationType={options.reduceMotion ? 'none' : 'fade'}
        onRequestClose={() => step === 'custom' ? setStep('list') : close()}>
        <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={close}/>
          <View style={[styles.dialog, {backgroundColor: c.surface}]} accessibilityViewIsModal>
            <View style={s.row}>
              <Text style={[s.title, {flex: 1, color: c.text}]} accessibilityRole="header">
                {step === 'custom' ? '카테고리 직접 입력' : '카테고리 선택'}
              </Text>
              <Action label="닫기" icon={X} iconOnly onPress={close}/>
            </View>
            {step === 'custom' ? <>
              <Field plain autoFocus maxLength={50} label="새 카테고리 이름" placeholder="새 카테고리 이름"
                value={draft} onChangeText={setDraft} returnKeyType="done" onSubmitEditing={confirm}/>
              <View style={s.row}>
                <Action label="목록으로" fill onPress={() => { Keyboard.dismiss(); setStep('list') }}/>
                <Action label="선택" tone="primary" fill disabled={!draft.trim()} onPress={confirm}/>
              </View>
            </> : <>
              <ScrollView style={{flexShrink: 1}} keyboardShouldPersistTaps="handled">
                {names.map(name => (
                  <Pressable key={name} accessibilityRole="radio" accessibilityState={{checked: selected === name}}
                    onPress={() => pick(name)}
                    style={({pressed}) => [s.row, styles.item, {backgroundColor: selected === name ? c.tint : pressed ? c.soft : c.surface}]}>
                    <Text style={[s.label, {flex: 1, color: selected === name ? c.accent : c.text}]}>{name || '미분류'}</Text>
                    {selected === name && <Check color={c.accent} size={20}/>}
                  </Pressable>
                ))}
              </ScrollView>
              <Action label="직접 입력" icon={Plus} tone="soft" onPress={() => setStep('custom')}/>
            </>}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  backdrop: {flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(10,18,34,0.45)'},
  dialog: {width: '100%', maxWidth: 440, maxHeight: '90%', padding: 16, borderRadius: 22, gap: 12},
  item: {paddingHorizontal: 12, paddingVertical: 12, minHeight: 48, borderRadius: 12},
})
