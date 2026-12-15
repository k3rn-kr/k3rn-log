import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator, Alert, BackHandler, Keyboard, KeyboardAvoidingView,
  Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import {
  ArrowLeft, Camera, ChevronRight, Eye, FilePenLine, List, Pin, Plus,
  RotateCcw, SquarePen, Trash2, X,
} from 'lucide-react-native'
import * as ImagePicker from 'expo-image-picker'
import { Image } from 'expo-image'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { api, absolute } from './api'
import { Markdown } from './Markdown'
import { usePalette } from './theme'
import { Action, Field, styles as s } from './manager/controls'
import CategorySelect from './manager/CategorySelect'
import { editPost, formatDay, preparePost, prepareProfile, seoulDay } from './manager/model'
import type { Section, Post, Owner } from './manager/model'

type Props = { initial: Section; onClose: () => void; onChanged: () => void }
type Mutation = 'post' | 'profile' | 'about' | 'delete' | 'restore'
const headings = { write: '새 글 쓰기', posts: '글 관리', trash: '휴지통', profile: '프로필', about: '내 소개' }
const errorText = (error: unknown) => error instanceof Error ? error.message : '잠시 후 다시 시도해 주세요.'

function report(title: string, error: unknown) {
  const detail = errorText(error)
  if (Platform.OS === 'web') window.alert(title + '\n' + detail)
  else Alert.alert(title, detail)
}

function confirmAction(title: string, detail: string, label: string, run: () => void, destructive = false) {
  if (Platform.OS === 'web') {
    if (window.confirm(title + '\n' + detail)) run()
    return
  }
  Alert.alert(title, detail, [
    { text: '취소', style: 'cancel' },
    { text: label, style: destructive ? 'destructive' : 'default', onPress: run },
  ])
}

export default function Manager({ initial, onClose, onChanged }: Props) {
  const c = usePalette()
  const scroll = useRef<ScrollView>(null)
  const lock = useRef(false)
  const fromList = useRef(false)
  const [section, setSection] = useState(initial)
  const [owner, setOwner] = useState<Owner>()
  const [busy, setBusy] = useState<Mutation | 'load' | 'photo' | null>(null)
  const [failure, setFailure] = useState('')
  const [notice, setNotice] = useState('')
  const [preview, setPreview] = useState(false)
  const [original, setOriginal] = useState<Post>()
  const [form, setForm] = useState(() => editPost())
  const postStart = useRef(form)
  const [about, setAbout] = useState('')
  const [name, setName] = useState('')
  const [bio, setBio] = useState('')
  const [links, setLinks] = useState<string[]>([])
  const [avatar, setAvatar] = useState<string | null>()
  const writing = section === 'write'
  const list = section === 'posts' || section === 'trash'
  const trash = section === 'trash'
  const canPreview = writing || section === 'about'
  const saving = busy !== null
  const heading = writing && original ? '글 수정' : headings[section]
  const dirty = owner && (writing
    ? (Object.keys(form) as (keyof typeof form)[]).some(key => form[key] !== postStart.current[key])
    : section === 'about' ? about !== owner.about
    : section === 'profile' && (name !== owner.profile.name || bio !== owner.profile.bio ||
      avatar !== undefined || JSON.stringify(links.filter(Boolean)) !== JSON.stringify(owner.profile.links ?? [])))

  const hydrate = useCallback((next: Owner) => {
    setOwner(next)
    setAbout(next.about)
    setName(next.profile.name)
    setBio(next.profile.bio)
    setLinks(next.profile.links ?? [])
    setAvatar(undefined)
  }, [])

  const load = useCallback(async () => {
    if (lock.current) return
    lock.current = true
    setBusy('load')
    setFailure('')
    setNotice('')
    try {
      hydrate(await api<Owner>('/api/owner/state'))
    } catch (error) {
      setFailure(errorText(error))
    } finally {
      lock.current = false
      setBusy(null)
    }
  }, [hydrate])
  useEffect(() => { void load() }, [load])

  function changePage(next: Section, post?: Post) {
    Keyboard.dismiss()
    setNotice('')
    setFailure('')
    setPreview(false)
    setSection(next)
    setOriginal(post)
    if (next === 'write') {
      fromList.current = true
      postStart.current = editPost(post)
      setForm(postStart.current)
    }
  }

  function back() {
    if (lock.current && busy !== 'load') return
    if (preview) {
      setPreview(false)
      return
    }
    const leave = () => {
      if (writing && fromList.current) changePage('posts')
      else onClose()
    }
    if (dirty) confirmAction('저장하지 않은 변경 사항이 있어요.', '변경 사항을 버리고 나갈까요?', '버리고 나가기', leave, true)
    else leave()
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true })
    return () => subscription.remove()
  })

  async function save(action: Mutation, payload: Record<string, unknown>, success: string) {
    if (lock.current) return
    lock.current = true
    Keyboard.dismiss()
    setBusy(action)
    setNotice('')
    setFailure('')
    try {
      const next = await api<Owner>('/api/owner/' + action, payload)
      hydrate(next)
      if (action === 'post') changePage('posts')
      setPreview(false)
      setNotice(success)
      scroll.current?.scrollTo({ y: 0, animated: false })
      onChanged()
    } catch (error) {
      report('저장하지 못했어요.', error)
    } finally {
      lock.current = false
      setBusy(null)
    }
  }

  function submit(draft = false) {
    if (lock.current) return
    try {
      if (writing) {
        const payload = preparePost(form, draft, original?.id)
        const send = () => { void save('post', payload, draft ? '초안을 저장했어요.' : '글을 발행했어요.') }
        if (draft && original && !original.draft) {
          confirmAction('글을 비공개로 바꿀까요?', '임시 저장하면 다시 발행할 때까지 이 글이 보이지 않아요.', '임시 저장', send)
        } else send()
      } else if (section === 'profile') {
        void save('profile', prepareProfile(name, bio, links, avatar), '프로필을 저장했어요.')
      } else if (section === 'about') {
        if (!about.trim()) throw new Error('소개 내용을 입력해 주세요.')
        void save('about', { about }, '소개를 저장했어요.')
      }
    } catch (error) {
      report('입력 내용을 확인해 주세요.', error)
    }
  }

  function move(item: Post) {
    confirmAction(trash ? '글을 복원할까요?' : '휴지통으로 옮길까요?', item.title, trash ? '복원' : '삭제', () => {
      void save(trash ? 'restore' : 'delete', { id: item.id }, trash ? '글을 복원했어요.' : '휴지통으로 옮겼어요.')
    }, !trash)
  }

  async function choosePhoto() {
    if (lock.current) return
    lock.current = true
    setBusy('photo')
    Keyboard.dismiss()
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1,
      })
      if (result.canceled) return
      const photo = result.assets[0]
      if (!photo?.uri) throw new Error('선택한 사진을 열 수 없어요.')
      const image = ImageManipulator.manipulate(photo.uri)
      if (photo.width > 1024 || photo.height > 1024) {
        image.resize(photo.width > photo.height ? { width: 1024 } : { height: 1024 })
      }
      const resized = await image.renderAsync()
      const { base64 } = await resized.saveAsync({ format: SaveFormat.JPEG, compress: 0.88, base64: true })
      if (!base64 || base64.length * 0.75 > 4 * 1024 * 1024) throw new Error('더 작은 사진을 선택해 주세요.')
      setAvatar('data:image/jpeg;base64,' + base64)
      setNotice('')
    } catch (error) {
      report('사진을 불러오지 못했어요.', error)
    } finally {
      lock.current = false
      setBusy(null)
    }
  }

  const title = { color: c.text }
  const note = [s.note, { color: c.muted }]
  const items = (trash ? owner?.trash : owner?.posts) ?? []
  const avatarUri = avatar === null ? absolute('/images/cat.webp') : avatar ?? (owner && absolute(owner.profile.avatar))
  const body = writing ? form.body : about
  const update = (changes: Partial<typeof form>) => setForm(current => ({ ...current, ...changes }))
  const input = { editable: !saving, onChange: () => { if (notice) setNotice('') } }
  const listControls = list && (
    <Action icon={trash ? List : Trash2} label={trash ? '글 관리' : '휴지통'} disabled={saving}
      onPress={() => changePage(trash ? 'posts' : 'trash')} />
  )

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[s.bar, { paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}>
          <Action icon={ArrowLeft} iconOnly label="뒤로 가기" onPress={back} disabled={saving && busy !== 'load'} />
          <Text accessibilityRole="header" style={[s.title, title, { flex: 1 }]} numberOfLines={1}>{heading}</Text>
          {owner && listControls}
          {owner && canPreview && <Action icon={preview ? SquarePen : Eye} label={preview ? '작성' : '미리보기'}
            disabled={saving} onPress={() => { Keyboard.dismiss(); setPreview(!preview) }} />}
        </View>

        {!owner ? (
          <View style={[s.centered, { flex: 1 }]}>
            {failure ? <>
              <Text accessibilityRole="alert" style={[s.note, { color: c.danger }]}>{failure}</Text>
              <Action icon={RotateCcw} label="다시 불러오기" onPress={load} tone="soft" />
            </> : <ActivityIndicator accessibilityLabel="관리 화면 불러오는 중" color={c.accent} />}
          </View>
        ) : (
          <ScrollView key={section + preview} ref={scroll} contentContainerStyle={s.page}
            keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            refreshControl={list ? <RefreshControl refreshing={busy === 'load'} onRefresh={load}
              colors={[c.accent]} tintColor={c.accent} enabled={!saving} /> : undefined}>
            {failure ? <View style={s.row}>
              <Text accessibilityRole="alert" style={[s.note, { color: c.danger, flex: 1 }]}>{failure}</Text>
              <Action label="다시 시도" onPress={load} />
            </View> : null}
            {notice ? <Text accessibilityLiveRegion="polite" style={[s.label, { color: c.accent }]}>{notice}</Text> : null}
            {list && <>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={note}>{items.length}개의 글</Text>
                {!trash && <Action icon={FilePenLine} tone="primary" label="새 글 쓰기"
                  disabled={saving} onPress={() => changePage('write')} />}
                {(busy === 'restore' || busy === 'delete') && <ActivityIndicator color={c.accent} />}
              </View>
              {!items.length && <View style={s.centered}>
                <Text style={note}>{trash ? '휴지통이 비어 있어요.' : '아직 작성한 글이 없어요.'}</Text>
              </View>}
              <View>
                {items.map(item => {
                  const details = trash && item.deletedAt
                    ? seoulDay(new Date(item.deletedAt)) + ' 삭제'
                    : [item.draft ? '초안' : '발행', item.published, item.category].filter(Boolean).join(' · ')
                  const info = <View style={{ flex: 1, gap: 4, paddingVertical: 8 }}>
                    <View style={s.row}>
                      {item.pinned && !trash && <Pin color={c.accent} size={16} />}
                      <Text numberOfLines={2} style={[s.title, title, { flexShrink: 1 }]}>{item.title}</Text>
                    </View>
                    <Text style={note} numberOfLines={2}>{details}</Text>
                  </View>
                  return <View key={item.id} style={[s.entry, { borderColor: c.line }]}>
                    {trash ? info : <Pressable accessibilityRole="button" accessibilityLabel={item.title + ' 수정, ' + details}
                      disabled={saving} onPress={() => changePage('write', item)}
                      style={({ pressed }) => [s.row, { flex: 1, opacity: pressed ? 0.6 : 1 }]}>
                      {info}<ChevronRight size={18} color={c.muted} />
                    </Pressable>}
                    <Action label={trash ? '복원' : item.title + ' 삭제'} iconOnly={!trash} icon={trash ? RotateCcw : Trash2}
                      tone={trash ? 'soft' : 'danger'} disabled={saving} onPress={() => move(item)} />
                  </View>
                })}
              </View>
            </>}

            {canPreview && (preview ? <>
              {writing && !!form.title && <Text style={[s.headline, title]}>{form.title}</Text>}
              {body.trim() ? <Markdown source={body} /> : <Text style={note}>아직 작성한 내용이 없어요.</Text>}
            </> : <>
              {writing && <Field {...input} label="글 제목" plain placeholder="글 제목" multiline maxLength={150}
                value={form.title} onChangeText={value => update({ title: value })}
                style={[s.headline, { backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 0, paddingVertical: 4 }]} />}
              <Field {...input} plain label={writing ? '본문' : '소개 본문'} multiline maxLength={writing ? 100000 : 20000}
                value={body} onChangeText={value => writing ? update({ body: value }) : setAbout(value)}
                placeholder={writing ? '마크다운으로 글을 써 보세요.' : '자신을 소개해 주세요.'}
                autoCorrect={false} textBreakStrategy="simple" height={280} style={{ maxHeight: 420, lineHeight: 28 }} />
              <Text style={[...note, { textAlign: 'right', marginTop: -12 }]}>{body.length.toLocaleString()}자 · 마크다운</Text>
              {writing && <>
                <Field {...input} label="목록 설명" multiline height={88} maxLength={500} value={form.description}
                  placeholder="글 목록에 표시할 짧은 설명" onChangeText={description => update({ description })} />
                <CategorySelect owner={owner} value={form.category} disabled={saving}
                  onChange={category => update({ category })} />
                <Field {...input} label="게시일" value={form.published} maxLength={10} keyboardType="numbers-and-punctuation"
                  onBlur={() => update({ published: formatDay(form.published) })}
                  placeholder="YYYY-MM-DD" onChangeText={published => update({ published })} />
                <Field {...input} label="태그" value={form.tags} placeholder="쉼표로 구분해 주세요."
                  onChangeText={tags => update({ tags })} />
                <Field {...input} label="표지 이미지 주소" maxLength={2048} autoCorrect={false} keyboardType="url"
                  autoCapitalize="none" placeholder="https:// 또는 /images/" value={form.image} onChangeText={image => update({ image })} />
                <Pressable accessibilityRole="switch" accessibilityLabel="글 목록 상단에 고정"
                  accessibilityState={{ checked: form.pinned }} disabled={saving}
                  onPress={() => update({ pinned: !form.pinned })} style={[s.row, { minHeight: 48 }]}>
                  <Text style={[s.label, title, { flex: 1 }]}>글 목록 상단에 고정</Text>
                  <Switch pointerEvents="none" accessible={false} value={form.pinned} trackColor={{ true: c.accent }} />
                </Pressable>
              </>}
            </>)}

            {section === 'profile' && <>
              <View style={{ alignItems: 'center', gap: 8 }}>
                <Image accessibilityLabel="프로필 사진" source={{ uri: avatarUri }}
                  style={{ width: 112, height: 112, borderRadius: 56, backgroundColor: c.soft }} />
                <View style={[s.row, { flexWrap: 'wrap', justifyContent: 'center' }]}>
                  <Action icon={Camera} tone="soft" label="사진 변경" onPress={choosePhoto} loading={busy === 'photo'} disabled={saving} />
                  <Action label="기본 사진" onPress={() => { setAvatar(null); setNotice('') }} disabled={saving} />
                </View>
              </View>
              <Field {...input} label="표시 이름" maxLength={30} value={name} onChangeText={setName} />
              <Field {...input} label="한 줄 소개" multiline height={96} maxLength={160} value={bio} onChangeText={setBio} />
              <View style={{ gap: 12 }}>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Text style={[s.label, title, { flex: 1 }]}>SNS 및 웹사이트</Text>
                  <Text style={note}>{links.length} / 8</Text>
                </View>
                {links.map((value, index) => <View key={index} style={s.row}>
                  <View style={{ flex: 1 }}>
                    <Field {...input} plain label={'공개 링크 ' + (index + 1)} value={value}
                      autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={2048} placeholder="https://"
                      onChangeText={text => setLinks(current => current.map((link, i) => i === index ? text : link))} />
                  </View>
                  <Action label={'공개 링크 ' + (index + 1) + ' 삭제'} iconOnly icon={X} disabled={saving}
                    onPress={() => { setLinks(links.filter((_, i) => i !== index)); setNotice('') }} />
                </View>)}
                {links.length < 8 && <Action label="링크 추가" icon={Plus} tone="soft" disabled={saving}
                  onPress={() => { setLinks([...links, '']); setNotice('') }} />}
                <Text style={note}>공개할 SNS나 웹사이트의 https:// 주소를 입력하세요.</Text>
              </View>
            </>}
          </ScrollView>
        )}

        {owner && !list && <View style={[s.bar, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }]}>
          {writing && <Action fill label="임시 저장" tone="soft" disabled={saving} onPress={() => submit(true)} />}
          <Action fill tone="primary" disabled={saving} loading={saving && busy !== 'photo'}
            label={saving && busy !== 'photo' ? '저장 중' : writing ? original && !original.draft ? '수정 발행' : '발행'
              : section === 'profile' ? '프로필 저장' : '소개 저장'} onPress={() => submit()} />
        </View>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}
