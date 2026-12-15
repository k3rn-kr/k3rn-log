import React, {useRef, useState} from 'react'
import {Alert, Keyboard, Text, TextInput, View} from 'react-native'
import {BookOpenText, CircleUserRound, Eye, EyeOff, FilePenLine, Files, LogOut, PencilLine, Settings2, Trash2, UserRoundPen} from 'lucide-react-native'
import {authenticate, logout} from './api'
import type {ManagerPage, Profile, User} from './model'
import {usePalette} from './theme'
import {Action,Avatar,Choice,css,Field,IconButton,Row} from './ui'

export default function Account({user,profile,update,manage,settings,afterLogin}:{
  user:User|null;profile?:Profile;update:(u:User|null)=>void;manage:(p:ManagerPage)=>void;settings:()=>void;afterLogin:()=>void
}){
  const c=usePalette()
  const [signup,change]=useState(false)
  const [name,setName]=useState('')
  const [password,setPassword]=useState('')
  const [show,reveal]=useState(false)
  const [busy,wait]=useState(false)
  const [error,setError]=useState('')
  const submitting=useRef(false)
  const input=useRef<TextInput>(null)
  const admin=user?.role==='admin'
  function reset(){
    setName(''); setPassword(''); setError(''); reveal(false); change(false)
  }
  async function submit(){
    if(submitting.current) return
    if(!name.trim()||!password) return setError('아이디와 비밀번호를 입력해 주세요.')
    if(signup && !/^[a-zA-Z0-9가-힣_]{2,20}$/.test(name.trim())) return setError('아이디는 한글, 영문, 숫자, 밑줄로 2~20자까지 쓸 수 있어요.')
    if(signup && password.length<10) return setError('비밀번호는 10자 이상 입력해 주세요.')
    submitting.current=true
    wait(true);setError('');Keyboard.dismiss()
    try {
      const next=await authenticate(signup,name,password)
      reset();update(next);afterLogin()
    }catch(e){setError(e instanceof Error?e.message:'다시 시도해 주세요.')}
    finally{wait(false);submitting.current=false}
  }
  async function leave(){
    if(submitting.current) return
    submitting.current=true;wait(true)
    try {await logout()}
    catch {Alert.alert('이 기기에서 로그아웃했어요','서버에 연결하지 못해 서버 세션은 만료될 때까지 남을 수 있어요.')}
    finally {reset();update(null);wait(false);submitting.current=false}
  }
  return <View style={css.page}>
    {user ? <>
      <View style={[css.row,{gap:16,paddingVertical:8}]}>
        {admin?<Avatar src={profile?.avatar||''} size={64}/>:<CircleUserRound color={c.accent} size={54} strokeWidth={1.3}/>}
        <View style={css.flex}>
          <Text style={[css.sub,{color:c.text}]}>{user.username}</Text>
          <Text style={[css.note,{color:c.muted}]}>{admin?'블로그 관리자':'회원'}</Text>
        </View>
      </View>
      {admin&&<>
        <Action label="새 글 쓰기" icon={PencilLine} tone="primary" onPress={()=>manage('write')}/>
        <View style={{backgroundColor:c.surface,borderRadius:20}}>
          <Row icon={Files} title="글 관리" onPress={()=>manage('posts')}/>
          <Row icon={UserRoundPen} title="프로필과 SNS" onPress={()=>manage('profile')}/>
          <Row icon={FilePenLine} title="소개 편집" onPress={()=>manage('about')}/>
          <Row icon={Trash2} title="휴지통" onPress={()=>manage('trash')}/>
        </View>
      </>}
    </>:<View style={{gap:20}}>
      <View style={[css.row,{gap:8}]}>
        <Choice title="로그인" active={!signup} onPress={()=>{if(!busy){change(false);setError('')}}}/>
        <Choice title="회원가입" active={signup} onPress={()=>{if(!busy){change(true);setError('')}}}/>
      </View>
      <Text style={[css.body,{color:c.muted}]}>{signup?'댓글을 쓸 때 아이디가 함께 표시돼요.':'웹에서 쓰던 블로그 계정으로 로그인하세요.'}</Text>
      <Field label="아이디" value={name} onChangeText={setName} placeholder={signup?'한글, 영문, 숫자, 밑줄 2~20자':'블로그 아이디'}
        autoCapitalize="none" autoCorrect={false} autoComplete="username" maxLength={20}
        editable={!busy} returnKeyType="next" onSubmitEditing={()=>input.current?.focus()}/>
      <View style={{gap:8}}>
        <Text style={[css.label,{color:c.text}]}>비밀번호</Text>
        <View style={[css.row,{backgroundColor:c.surface,borderRadius:12,borderWidth:1,borderColor:c.line,paddingRight:4}]}>
          <TextInput ref={input} accessibilityLabel="비밀번호" secureTextEntry={!show} editable={!busy}
            placeholder={signup?'10~128자':'비밀번호 입력'} placeholderTextColor={c.faint}
            value={password} onChangeText={setPassword} autoComplete={signup?'new-password':'current-password'}
            returnKeyType="done" onSubmitEditing={submit} autoCorrect={false} autoCapitalize="none" maxLength={128}
            style={[css.body,{paddingHorizontal:12,minHeight:50,flex:1,color:c.text}]}/>
          <IconButton icon={show?EyeOff:Eye} label={show?'비밀번호 숨기기':'비밀번호 보기'} onPress={()=>reveal(!show)} color={c.muted}/>
        </View>
      </View>
      {!!error&&<Text accessibilityRole="alert" style={[css.note,{color:c.danger}]}>{error}</Text>}
      <Action tone="primary" label={signup?'회원가입':'로그인'} loading={busy} onPress={submit}/>
    </View>}
    <View style={{backgroundColor:c.surface,borderRadius:20}}>
      <Row icon={Settings2} title="화면 설정" onPress={settings}/>
      {!!user&&<Row icon={LogOut} title={busy?'로그아웃 중':'로그아웃'} onPress={leave}/>}
    </View>
  </View>
}
