import React, {useCallback, useEffect, useRef, useState} from 'react'
import {ActivityIndicator, AppState, BackHandler, Keyboard, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, Text, View} from 'react-native'
import {SafeAreaProvider, SafeAreaView, useSafeAreaInsets} from 'react-native-safe-area-context'
import {StatusBar} from 'expo-status-bar'
import {useFonts} from 'expo-font'
import {ArrowLeft, ArrowUp, BookOpen, CircleUserRound, House, Library, PenLine, Settings2} from 'lucide-react-native'
import {api, onExpired, restore, visit} from './src/api'
import {Blog,domain,Filter,ManagerPage,ordered,Post,User} from './src/model'
import {Preferences,usePalette,useSettings} from './src/theme'
import {css,IconButton,Tap} from './src/ui'
import {About,Archive,Home} from './src/Browse'
import {OpenLink} from './src/Markdown'
import Account from './src/Account'
import Reader from './src/Reader'
import Manager from './src/Manager'
import Appearance from './src/Appearance'

const tabs=[
  {key:'home',name:'홈',icon:House},
  {key:'archive',name:'아카이브',icon:Library},
  {key:'about',name:'소개',icon:BookOpen},
  {key:'account',name:'내 계정',icon:CircleUserRound}
] as const
type Tab=typeof tabs[number]['key']
type Screen=Tab|'read'|'settings'
type Route={screen:Screen;id?:string;focus?:boolean}
const root:Route={screen:'home'}
const initial:Route[]=[root]

function BlogApp(){
  const c=usePalette()
  const {options}=useSettings()
  const insets=useSafeAreaInsets()
  const [stack,setStack]=useState(initial)
  const current=stack[stack.length-1]
  const {screen}=current
  const [manager,setManager]=useState<ManagerPage|null>(null)
  const [filter,setFilter]=useState<Filter>({})
  const [user,setUser]=useState<User|null>(null)
  const [sessionReady,setReady]=useState(false)
  const [sessionError,setSessionError]=useState('')
  const [blog,setBlog]=useState<Blog|null>(null)
  const [error,setError]=useState('')
  const [pending,setPending]=useState(true)
  const [progress,setProgress]=useState(0)
  const [scrolled,setScrolled]=useState(false)
  const scroll=useRef<ScrollView>(null)
  const positions=useRef(new WeakMap<Route,number>())
  const loadIndex=useRef(0)
  const lastUpdate=useRef(0)
  const mounted=useRef(true)
  const post=blog?.posts.find(p=>p.id===current.id)
  const full=screen==='home' && options.banner
  const admin=user?.role==='admin'
  const title=screen==='settings'?'화면 설정':screen==='read'?post?.title||'글 읽기':tabs.find(t=>t.key===screen)?.name
  const refresh=useCallback(async()=>{
    const index=++loadIndex.current
    setPending(true)
    try {
      const next=await api<Blog>('/api/mobile')
      if(!next.profile||!Array.isArray(next.posts)) throw new Error('블로그 데이터를 확인해 주세요.')
      if(mounted.current&&index===loadIndex.current){
        setBlog(next); setError(''); lastUpdate.current=Date.now()
      }
    }catch(e){
      if(mounted.current&&index===loadIndex.current) setError(e instanceof Error?e.message:'글을 불러오지 못했어요.')
    }finally{ if(mounted.current&&index===loadIndex.current) setPending(false) }
  },[])
  const check=useCallback(async()=>{
    try{setUser(await restore());setSessionError('')}
    catch{setSessionError('로그인 상태를 확인하지 못했어요.')}
    finally{setReady(true)}
  },[])
  useEffect(()=>{
    mounted.current=true
    void refresh();void check()
    onExpired(()=>{setUser(null);setManager(null);setSessionError('로그인이 만료됐어요. 다시 로그인해 주세요.');setStack([{screen:'account'}])})
    const sub=AppState.addEventListener('change',s=>{
      if(s==='active'&&Date.now()-lastUpdate.current>60000) void refresh()
    })
    return ()=>{mounted.current=false;sub.remove();onExpired()}
  },[check,refresh])
  function jump(y=0){scroll.current?.scrollTo({y:Math.max(0,y),animated:!options.reduceMotion})}
  const back=useCallback(()=>{
    Keyboard.dismiss()
    if(stack.length>1) setStack(s=>s.slice(0,-1))
    else if(screen!=='home') setStack(initial)
    else return false
    return true
  },[screen,stack.length])
  useEffect(()=>{
    if(manager) return
    const sub=BackHandler.addEventListener('hardwareBackPress',back)
    return ()=>sub.remove()
  },[manager,back])
  useEffect(()=>{
    setProgress(0);setScrolled(false)
    if(manager) return
    const y=positions.current.get(current)
    if(!y) return
    const frame=requestAnimationFrame(()=>scroll.current?.scrollTo({y,animated:false}))
    return ()=>cancelAnimationFrame(frame)
  },[current,manager])
  function push(next:Route){Keyboard.dismiss();setStack(s=>[...s,next])}
  function tab(next:Tab){
    Keyboard.dismiss()
    if(next===screen && stack.length===1){jump();return}
    setStack([{screen:next}])
  }
  function browse(f:Filter={},focus=false){setFilter(f);push({screen:'archive',focus})}
  function read(p:Post){ push({screen:'read',id:p.id}) }
  function settings(){push({screen:'settings'})}
  function link(url:string){
    const path=url.startsWith(domain+'/')?url.slice(domain.length):url
    const key=path.split(/[?#]/)[0].replace(/\/$/,'')
    if(path==='/') return tab('home')
    if(key==='/about') return tab('about')
    if(['/archive','/categories','/tags'].includes(key)){
      const params=new URLSearchParams(path.split('?')[1]||'')
      return browse({tag:params.get('tag')||undefined,category:params.get('category')||undefined})
    }
    const p=blog?.posts.find(v=>v.url.replace(/\/$/,'')===key)
    if(p) return read(p)
    visit(url)
  }
  if(manager && admin) return <View style={{flex:1,backgroundColor:c.bg}}>
    <StatusBar style={c.dark?'light':'dark'}/>
    <Manager initial={manager} onClose={()=>setManager(null)} onChanged={refresh}/>
  </View>
  return <OpenLink.Provider value={link}>
    <StatusBar style={c.dark||(full&&!scrolled)?'light':'dark'}/>
    <SafeAreaView edges={screen==='home'?['left','right']:['left','right','top']} style={{flex:1,backgroundColor:c.bg}}>
      <KeyboardAvoidingView style={{flex:1,alignSelf:'center',width:'100%',maxWidth:760}} behavior={Platform.OS==='ios'?'padding':undefined}>
        {screen!=='home'&&<View style={{...css.row,paddingHorizontal:stack.length>1?8:20,minHeight:72,gap:4}}>
          {stack.length>1&&<IconButton label="뒤로" icon={ArrowLeft} onPress={back}/>}
          <Text numberOfLines={1} accessibilityRole="header" style={[screen==='read'?css.label:css.title,{color:c.text,flex:1}]}>{title}</Text>
          {screen==='read'&&<IconButton label="맨 위로" icon={ArrowUp} onPress={()=>jump()}/>}
          {screen==='about'&&admin&&<IconButton label="소개 편집" icon={PenLine} color={c.accent} onPress={()=>setManager('about')}/>}
          {screen==='archive'&&<IconButton label="화면 설정" icon={Settings2} onPress={settings}/>}
        </View>}
        {screen==='read'&&<View style={{height:2,marginBottom:16,backgroundColor:c.line}}>
          <View style={{width:(progress*100+'%') as any,backgroundColor:c.accent,height:2}}/>
        </View>}
        <ScrollView key={screen+'-'+stack.length+'-'+(current.id||'')} ref={scroll} style={css.flex}
          scrollEventThrottle={48} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={['home','about','archive'].includes(screen)?
            <RefreshControl refreshing={pending&&!!blog} onRefresh={refresh} tintColor={full?'white':c.accent} colors={[c.accent]} progressViewOffset={full?insets.top:0}/>:undefined}
          onScroll={({nativeEvent:e})=>{
            const y=e.contentOffset.y
            positions.current.set(current,y)
            if(screen==='home')setScrolled(y>270)
            if(screen==='read')setProgress(Math.max(0,Math.min(1,y/Math.max(1,e.contentSize.height-e.layoutMeasurement.height))))
          }}>
          {screen==='home'&&<Home blog={blog} read={read} about={()=>tab('about')} archive={()=>tab('archive')}
            search={()=>browse({},true)} settings={settings} write={admin?()=>setManager('write'):undefined}
            pending={pending} error={error} retry={refresh}/>}
          {screen==='archive'&&<Archive blog={blog} read={read} filter={filter} set={setFilter} focus={!!current.focus}/>}
          {screen==='about'&&<About blog={blog}/>}
          {screen==='read'&&(post&&blog?<Reader post={post} posts={ordered(blog.posts,false)} user={user}
            onLogin={()=>push({screen:'account'})} jump={jump} read={read} browse={browse}/>:
            <Text style={[css.body,{padding:20,color:c.muted}]}>지금은 이 글을 읽을 수 없어요.</Text>)}
          {screen==='settings'&&<Appearance/>}
          {screen==='account'&&(sessionReady?<>
            {!!sessionError&&<Tap onPress={check} style={{paddingHorizontal:20,paddingBottom:18}}>
              <Text style={[css.note,{color:c.danger}]}>{sessionError} 다시 확인</Text>
            </Tap>}
            <Account user={user} profile={blog?.profile} update={u=>{setUser(u);setSessionError('')}} settings={settings}
              manage={setManager} afterLogin={()=>{if(stack.length>1)back()}}/>
          </>:<ActivityIndicator color={c.accent}/>)}
        </ScrollView>
        <View style={{...css.row,gap:0,backgroundColor:c.surface,borderTopWidth:1,borderTopColor:c.line,paddingTop:6,paddingBottom:Math.max(insets.bottom,8)}}>
          {tabs.map(({name,key,icon:Icon},i)=>{
            const active=key===screen||(screen==='read'&&key===stack[0].screen)
            const ink=active?c.accent:c.muted
            return <React.Fragment key={key}>
              {admin&&i===2&&<IconButton label="새 글 쓰기" icon={PenLine} backgroundColor={c.accent} color={c.surface} onPress={()=>setManager('write')}/>}
              <Tap onPress={()=>tab(key)} role="tab" selected={active} label={name} style={{flex:1,alignItems:'center',paddingVertical:2,gap:2}}>
                <View style={{width:54,height:32,borderRadius:18,alignItems:'center',justifyContent:'center',backgroundColor:active?c.tint:'transparent'}}>
                  <Icon color={ink} strokeWidth={active?2.2:1.75} size={22}/>
                </View>
                <Text style={[css.tiny,{color:ink}]}>{name}</Text>
              </Tap>
            </React.Fragment>
          })}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </OpenLink.Provider>
}

export default function App(){
  const [ready,error]=useFonts({
    'Pretendard-Regular':require('./assets/Pretendard-Regular.otf'),
    'Pretendard-Medium':require('./assets/Pretendard-Medium.otf'),
    'Pretendard-Bold':require('./assets/Pretendard-Bold.otf')
  })
  if(!ready&&!error) return <View style={{flex:1,backgroundColor:'#1C3255',alignItems:'center',justifyContent:'center'}}><ActivityIndicator color="white"/></View>
  return <SafeAreaProvider><Preferences><BlogApp/></Preferences></SafeAreaProvider>
}
