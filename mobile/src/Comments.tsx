import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator, Alert, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native'
import { RefreshCw, Trash2 } from 'lucide-react-native'
import { api } from './api'
import type { Post, Reply, User } from './model'
import { fonts, usePalette } from './theme'

type Props = { post: Post; user: User | null; onLogin: () => void }
type Task = 'read' | 'send' | number
const dateFormat = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul',
})

// Keep the draft for this post if sign-in expires, but never show it to another account.
export default function Comments(props: Props) {
  return <Thread key={props.post.url} {...props} />
}

function Thread({ post, user, onLogin }: Props) {
  const c = usePalette()
  const [draft, setDraft] = useState({ author: user?.id, text: '' })
  const [replies, setReplies] = useState<Reply[] | null>(null)
  const [busy, setBusy] = useState<Task | null>('read')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [focused, setFocused] = useState(false)
  const pending = useRef(false)
  const revision = useRef(0)
  const text = draft.author === user?.id ? draft.text : ''
  const length = [...text].length
  const locked = busy !== null
  const canSend = user && !locked && !!text.trim() && length <= 1500

  async function request(task: Task) {
    if (pending.current || (task === 'send' && !canSend)) return
    pending.current = true
    const version = ++revision.current
    const path = task === 'read' ? '/api/comments?post=' + encodeURIComponent(post.url)
      : task === 'send' ? '/api/comments' : '/api/comments/delete'
    const data = task === 'read' ? undefined
      : task === 'send' ? { post: post.url, text: text.trim() } : { post: post.url, id: task }
    setBusy(task)
    setError('')
    setNotice('')
    if (task !== 'read') Keyboard.dismiss()
    try {
      const result = await api<{ comments: Reply[] }>(path, data)
      if (version !== revision.current) return
      setReplies(result.comments)
      if (task === 'send') setDraft({ author: user?.id, text: '' })
      if (task !== 'read') setNotice(task === 'send' ? '댓글을 등록했어요.' : '댓글을 삭제했어요.')
    } catch (reason) {
      if (version === revision.current) {
        setError(reason instanceof Error ? reason.message : '댓글을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.')
      }
    } finally {
      if (version === revision.current) {
        pending.current = false
        setBusy(null)
      }
    }
  }

  useEffect(() => {
    setReplies(null)
    void request('read')
    return () => {
      // Ignore replies or confirmation dialogs from the previous post or account.
      revision.current++
      pending.current = false
    }
  }, [post.url, user?.id, user?.role])

  function confirmDelete(reply: Reply) {
    if (pending.current || !user || !reply.canDelete) return
    const version = revision.current
    const remove = () => { if (version === revision.current) void request(reply.id) }
    const title = '이 댓글을 삭제할까요?'
    const snippet = [...reply.text].slice(0, 80).join('')
    const message = snippet + (snippet.length < reply.text.length ? '…' : '') + '\n\n삭제한 댓글은 복구할 수 없어요.'
    if (Platform.OS === 'web') {
      if (window.confirm(title + '\n' + message)) remove()
      return
    }
    Alert.alert(title, message, [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: remove },
    ])
  }

  const meta = [s.meta, { color: c.muted }]
  const action = [s.button, { backgroundColor: c.accent }]
  const actionText = [s.medium, { color: c.bg }]
  return (
    <View style={[s.thread, { borderColor: c.line }]}>
      <View style={s.row}>
        <Text accessibilityRole="header" style={[s.heading, { color: c.text }]}>댓글</Text>
        {replies && <Text style={[s.medium, { color: c.accent }]}>
          {replies.length >= 100 ? '최근 100개' : replies.length}
        </Text>}
        <View style={s.spacer} />
        <Pressable accessibilityRole="button" accessibilityLabel="댓글 새로고침"
          disabled={locked} onPress={() => request('read')}
          style={({ pressed }) => [s.icon, pressed && { backgroundColor: c.soft }]}>
          {busy === 'read' ? <ActivityIndicator color={c.accent} /> : <RefreshCw size={18} color={c.muted} />}
        </Pressable>
      </View>

      {user ? (
        <View style={[s.composer, { backgroundColor: c.surface, borderColor: focused ? c.accent : c.line }]}>
          <TextInput multiline accessibilityLabel="댓글 내용" value={text}
            editable={busy !== 'send'} maxLength={3000}
            placeholder="댓글을 남겨 주세요." placeholderTextColor={c.faint}
            keyboardAppearance={c.dark ? 'dark' : 'light'} selectionColor={c.accent}
            onChangeText={value => setDraft({ author: user.id, text: value })}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            style={[s.body, s.input, { color: c.text }]} />
          <View style={s.row}>
            <Text numberOfLines={1} style={[s.medium, s.spacer, { color: c.text }]}>{user.username}</Text>
            <Text style={[s.meta, { color: length > 1500 ? c.danger : c.muted }]}>{length} / 1500</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="댓글 등록" disabled={!canSend}
              accessibilityState={{ disabled: !canSend, busy: busy === 'send' }}
              onPress={() => request('send')}
              style={({ pressed }) => [...action, { opacity: busy === 'send' ? 1 : !canSend ? 0.45 : pressed ? 0.75 : 1 }]}>
              {busy === 'send' ? <ActivityIndicator color={c.bg} /> : <Text style={actionText}>등록</Text>}
            </Pressable>
          </View>
          {length > 1500 && <Text accessibilityRole="alert" style={[s.meta, { color: c.danger }]}>
            댓글을 1,500자 이내로 줄여 주세요.
          </Text>}
        </View>
      ) : (
        <View style={[s.row, s.guest, { backgroundColor: c.soft }]}>
          <Text style={[s.spacer, s.medium, { color: c.text }]}>로그인하면 댓글을 남길 수 있어요.</Text>
          <Pressable accessibilityRole="button" onPress={onLogin}
            style={({ pressed }) => [...action, { opacity: pressed ? 0.75 : 1 }]}>
            <Text style={actionText}>로그인</Text>
          </Pressable>
        </View>
      )}
      {error ? <View style={s.row}>
        <Text accessibilityRole="alert" style={[s.meta, s.spacer, { color: c.danger }]}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={() => request('read')} disabled={locked}
          style={({ pressed }) => [s.button, { backgroundColor: pressed ? c.soft : c.tint }]}>
          <Text style={[s.medium, { color: c.accent }]}>새로고침</Text>
        </Pressable>
      </View> : notice ? <Text accessibilityLiveRegion="polite" style={meta}>{notice}</Text> : null}
      {replies?.length === 0 && !error && !notice && <Text style={meta}>아직 댓글이 없어요.</Text>}
      {replies?.map(reply => (
        <View key={reply.id} style={[s.reply, { borderColor: c.line }]}>
          <View style={s.row}>
            <View style={s.spacer}>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                <Text style={[s.author, { color: c.text }]}>{reply.username}</Text>
                {reply.role === 'admin' && <Text style={[s.meta, { color: c.accent }]}>관리자</Text>}
              </View>
              <Text style={meta}>{dateFormat.format(new Date(reply.createdAt))}</Text>
            </View>
            {user && reply.canDelete && <Pressable accessibilityRole="button"
              accessibilityLabel={reply.username + '님의 댓글 삭제'} disabled={locked}
              onPress={() => confirmDelete(reply)}
              style={({ pressed }) => [s.icon, { opacity: pressed || locked ? 0.6 : 1 }]}>
              {busy === reply.id ? <ActivityIndicator color={c.danger} /> : <Trash2 size={18} color={c.danger} />}
            </Pressable>}
          </View>
          <Text selectable style={[s.body, { color: c.text }]}>{reply.text}</Text>
        </View>
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  thread: { marginTop: 32, paddingTop: 20, paddingBottom: 24, borderTopWidth: 1, gap: 16 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  spacer: { flex: 1 },
  heading: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 32 },
  medium: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 24 },
  meta: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 20 },
  author: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 24, flexShrink: 1 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 26 },
  input: { minHeight: 88, maxHeight: 200, padding: 4, textAlignVertical: 'top' },
  composer: { borderRadius: 16, padding: 12, borderWidth: 1, gap: 8 },
  guest: { borderRadius: 16, padding: 16, gap: 16 },
  button: { minHeight: 44, minWidth: 60, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  reply: { paddingTop: 16, gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
})
