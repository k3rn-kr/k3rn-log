import React, {useDeferredValue, useState} from 'react'
import {ActivityIndicator, Platform, ScrollView, Text, TextInput, useWindowDimensions, View} from 'react-native'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {Image} from 'expo-image'
import {ArrowRight, ArrowUpRight, ChevronRight, Grid2X2, List, Moon, Music2, Pin, Rss, Search, SlidersHorizontal, Sun, X} from 'lucide-react-native'
import {visit} from './api'
import {Markdown} from './Markdown'
import {absolute, Blog, excerpt, Filter, matches, ordered, Post, socialName} from './model'
import {fonts, usePalette, useSettings} from './theme'
import {Action, Avatar, Choice, css, IconButton, Row, Tap} from './ui'

export function Banner({settings,search}:{settings:()=>void;search:()=>void}){
  const c=usePalette()
  const {options,save}=useSettings()
  const top=useSafeAreaInsets().top
  const {width,height}=useWindowDimensions()
  const w=Math.min(width,760)
  const panoramic=w>=600 || width>height
  const h=Math.round(panoramic?w*.46:Math.min(w*.98,Math.max(320,height*.47)))
  const ink=options.banner?'white':c.text
  const shadow=options.banner?{textShadowColor:'#162B6059',textShadowRadius:9,textShadowOffset:{width:0,height:2}}:{}
  return <View style={{height:options.banner?h:top+74,backgroundColor:options.banner?'#4267B8':c.bg,overflow:'hidden'}}>
    {options.banner&&<Image source={panoramic?require('../assets/dusk.webp'):require('../assets/dusk-mobile.webp')}
      contentFit="cover" contentPosition={{top:'69%',left:'50%'}} style={{position:'absolute',width:'100%',height:h}}/>}
    <View style={{...css.row,justifyContent:'space-between',marginTop:top+6,paddingHorizontal:12}}>
      {options.banner?<IconButton color={ink} label="화면 설정" icon={SlidersHorizontal} onPress={settings}/>:
        <Tap onPress={settings} label="화면 설정" style={{paddingLeft:8}}><Text style={[css.title,{color:c.accent}]}>k3rn</Text></Tap>}
      <View style={[css.row,{gap:0}]}>
        {!options.banner&&<IconButton color={ink} label="화면 설정" icon={SlidersHorizontal} onPress={settings}/>}
        <IconButton color={ink} label="글 검색" icon={Search} onPress={search}/>
        <IconButton color={ink} label={c.dark?'라이트 모드':'다크 모드'} icon={c.dark?Sun:Moon} onPress={()=>save({mode:c.dark?'light':'dark'})}/>
      </View>
    </View>
    {options.banner&&<View pointerEvents="none" style={{position:'absolute',top:Math.max(top+48,h*(panoramic?.2:.19)),width:'100%',alignItems:'center'}}>
      <Text maxFontSizeMultiplier={1.25} style={[shadow,{fontSize:panoramic?38:48,lineHeight:panoramic?45:57,color:ink,fontFamily:fonts.bold,letterSpacing:-2}]}>k3rn</Text>
      <Text maxFontSizeMultiplier={1.25} style={[shadow,css.label,{color:ink,fontSize:15,lineHeight:22}]}>내 방의 PC에서 보내는 기록</Text>
    </View>}
  </View>
}
type BrowseProps={blog:Blog|null;read:(p:Post)=>void}
export function Home({blog,read,about,archive,search,settings,write,pending,error,retry}:BrowseProps&{
  about:()=>void;archive:()=>void;search:()=>void;settings:()=>void;write?:(()=>void);pending:boolean;error:string;retry:()=>void
}){
  const c=usePalette()
  const {options,save}=useSettings()
  const [limit,setLimit]=useState(12)
  const posts=ordered(blog?.posts||[])
  const grid=options.grid && posts.length>1
  const intro=blog?.about.replace(/^\s*#\s+[^\n]+/, '').trim().split(/\n\s*\n/)[0]
  return <View>
    <Banner settings={settings} search={search}/>
    <View style={[css.page,{gap:18,backgroundColor:c.bg,borderTopLeftRadius:26,borderTopRightRadius:26,marginTop:options.banner?-18:0,paddingTop:options.banner?20:6}]}>
      {blog&&<Tap onPress={about} label={blog.profile.name+' 소개 읽기'} style={css.row}>
        <Avatar key={blog.profile.avatar} src={blog.profile.avatar} size={50}/>
        <View style={{flex:1,gap:2,marginLeft:3}}>
          <Text numberOfLines={1} style={[css.sub,{fontSize:19,color:c.text}]}>{blog.profile.name}</Text>
          <Text numberOfLines={1} style={[css.note,{color:c.muted}]}>{blog.profile.bio||'k3rn.c01.kr'}</Text>
        </View>
        <ChevronRight color={c.faint} size={20}/>
      </Tap>}
      {!!error&&<View style={[css.card,{backgroundColor:c.surface}]}>
        <Text accessibilityRole="alert" style={[css.body,{color:c.text}]}>{error}</Text>
        <Action label="다시 불러오기" loading={pending} tone="soft" onPress={retry}/>
      </View>}
      {!blog && !error && <ActivityIndicator color={c.accent} style={{marginTop:55}}/>}
      {!!blog&&<>
        <View style={{height:1,backgroundColor:c.line}}/>
        <View style={[css.row,{justifyContent:'space-between',minHeight:32}]}>
          <Text style={[css.sub,{color:c.text,flex:1}]}>최근 글</Text>
          {posts.length>1&&<IconButton label={options.grid?'목록 보기':'격자 보기'} icon={options.grid?List:Grid2X2} color={c.muted} onPress={()=>save({grid:!options.grid})}/>}
          {posts.length>0&&<Tap label="전체 글 보기" onPress={archive} style={{...css.row,gap:3,minHeight:44}}>
            <Text style={[css.note,{fontFamily:fonts.medium,color:c.accent}]}>전체 {posts.length}</Text>
            <ArrowRight size={16} color={c.accent}/>
          </Tap>}
        </View>
        {!posts.length?<View style={{gap:24}}>
          <Text style={[css.body,{color:c.muted,marginTop:-10}]}>아직 공개된 글이 없어요.</Text>
          {write&&<Action label="첫 글 쓰기" tone="primary" onPress={write}/>}
          {!!intro&&<Tap onPress={about} style={{...css.card,backgroundColor:c.surface,gap:10}}>
            <View style={[css.row,{justifyContent:'space-between'}]}>
              <Text style={[css.label,{fontFamily:fonts.bold,color:c.accent}]}>블로그 소개</Text>
              <ArrowRight size={18} color={c.accent}/>
            </View>
            <Text numberOfLines={4} style={[css.body,{color:c.text}]}>{excerpt(intro)}</Text>
          </Tap>}
        </View>:<View style={{flexDirection:'row',flexWrap:'wrap',gap:14}}>
          {posts.slice(0,limit).map(p=><Tap key={p.id} onPress={()=>read(p)} style={{flexBasis:grid?'45%':'100%',flexGrow:grid?1:0,maxWidth:grid?'48%':'100%',backgroundColor:c.surface,borderRadius:20,overflow:'hidden'}}>
            {!!p.image&&<Image source={{uri:absolute(p.image)}} contentFit="cover" style={{width:'100%',aspectRatio:grid?1.4:2.05}}/>}
            <View style={{padding:grid?14:19,gap:8}}>
              <View style={[css.row,{gap:6}]}>
                {!!p.pinned&&<Pin size={15} color={c.accent} accessibilityLabel="고정 글"/>}
                <Text style={[css.tiny,{color:c.muted}]}>{p.published.replace(/-/g,'. ')}</Text>
                {!!p.category&&!grid&&<Text numberOfLines={1} style={[css.tiny,{color:c.accent,flex:1}]}>{p.category}</Text>}
              </View>
              <Text numberOfLines={3} style={[grid?css.label:css.sub,{color:c.text,fontFamily:fonts.bold}]}>{p.title}</Text>
              {!grid&&<Text numberOfLines={2} style={[css.note,{color:c.muted}]}>{p.description||excerpt(p.body)}</Text>}
              {!grid&&p.tags.length>0&&<Text numberOfLines={1} style={[css.note,{color:c.accent}]}>{p.tags.map(v=>'#'+v).join('  ')}</Text>}
            </View>
          </Tap>)}
        </View>}
        {posts.length>limit&&<Action tone="soft" label="글 더 보기" onPress={()=>setLimit(limit+12)}/>}
      </>}
    </View>
  </View>
}

export function Archive({blog,filter,set,focus,read}:BrowseProps&{filter:Filter;set:(f:Filter)=>void;focus:boolean}){
  const c=usePalette()
  const posts=blog?.posts||[]
  const categories=[...new Set(posts.map(p=>p.category).filter(Boolean))]
  const tags=[...new Set(posts.flatMap(p=>p.tags))]
  const query=useDeferredValue(filter.query)
  const visible=ordered(matches(posts,{...filter,query}),false)
  const filtered=!!(query||filter.category||filter.tag)
  return <View style={css.page}>
    <View style={[css.row,{backgroundColor:c.surface,borderRadius:17,paddingLeft:16,paddingRight:4}]}>
      <Search color={c.muted} size={20}/>
      <TextInput value={filter.query||''} onChangeText={v=>set({...filter,query:v})} autoFocus={focus}
        accessibilityLabel="글 검색" placeholder="제목, 본문, 태그 검색" placeholderTextColor={c.faint}
        autoCapitalize="none" autoCorrect={false} returnKeyType="search" style={[css.body,{flex:1,minHeight:54,color:c.text}]}/>
      {!!filter.query&&<IconButton label="검색어 삭제" icon={X} onPress={()=>set({...filter,query:''})}/>}
    </View>
    {categories.length>0&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
      <Choice title="전체" active={!filter.category} onPress={()=>set({...filter,category:''})}/>
      {categories.map(item=><Choice title={item} key={item} active={item===filter.category} onPress={()=>set({...filter,category:filter.category===item?'':item})}/>)}
    </ScrollView>}
    {tags.length>0&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:16}}>
      {tags.map(tag=><Tap key={tag} onPress={()=>set({...filter,tag:filter.tag===tag?'':tag})} selected={filter.tag===tag} style={{minHeight:42,justifyContent:'center'}}>
        <Text style={[css.label,{color:filter.tag===tag?c.accent:c.muted,fontFamily:filter.tag===tag?fonts.bold:fonts.regular}]}>{'#'+tag}{filter.tag===tag?' ×':''}</Text>
      </Tap>)}
    </ScrollView>}
    <View style={[css.row,{justifyContent:'space-between'}]}>
      <Text style={[css.label,{color:c.muted}]}>{filtered?'검색 결과 ':'전체 글 '}{visible.length}개</Text>
      {filtered&&<Action label="초기화" onPress={()=>set({})}/>}
    </View>
    <View>
      {visible.map((p,i)=><View key={p.id}>
        {p.published.slice(0,4)!==visible[i-1]?.published.slice(0,4)&&<Text style={[css.sub,{color:c.text,marginTop:i?26:0,marginBottom:4}]}>{p.published.slice(0,4)}</Text>}
        <Tap onPress={()=>read(p)} style={{...css.row,paddingVertical:18,borderBottomWidth:1,borderColor:c.line}}>
          <Text style={[css.note,{color:c.muted,width:52}]}>{p.published.slice(5).replace('-','.')}</Text>
          <View style={{flex:1,gap:3}}>
            <Text style={[css.label,{color:c.text}]}>{p.title}</Text>
            {!!p.category&&<Text style={[css.note,{color:c.accent}]}>{p.category}</Text>}
          </View>
          <ChevronRight color={c.faint} size={18}/>
        </Tap>
      </View>)}
      {!visible.length&&<Text style={[css.body,{color:c.muted}]}>{!blog?'홈에서 블로그를 다시 불러와 주세요.':filtered?'조건에 맞는 글이 없어요.':'아직 공개된 글이 없어요.'}</Text>}
    </View>
  </View>
}

export function About({blog}:{blog:Blog|null}){
  const c=usePalette()
  const profile=blog?.profile
  const about=blog?.about||''
  const heading=about.match(/^\s*#\s+([^\n]+)/)?.[1]?.trim()
  return <View style={css.page}>
    <View style={{alignItems:'center',gap:10,paddingVertical:8}}>
      <Avatar key={profile?.avatar} size={92} src={profile?.avatar||''}/>
      <Text style={[css.title,{color:c.text}]}>{profile?.name||'k3rn'}</Text>
      {!!profile?.bio&&<Text style={[css.body,{color:c.muted,textAlign:'center'}]}>{profile.bio}</Text>}
    </View>
    {!blog&&<Text style={[css.body,{color:c.muted}]}>홈에서 블로그를 다시 불러와 주세요.</Text>}
    {!!about&&<View style={[css.card,{backgroundColor:c.surface}]}>
      <Markdown source={heading===profile?.name?about.replace(/^\s*#\s+[^\n]+/,'').trim():about}/>
    </View>}
    <View style={{backgroundColor:c.surface,borderRadius:20}}>
      {profile?.links.map(url=><Row key={url} icon={socialName(url)==='Spotify'?Music2:ArrowUpRight} title={socialName(url)} external onPress={()=>visit(url)}/>)}
      <Row title="웹에서 보기" detail="k3rn.c01.kr" icon={ArrowUpRight} external onPress={()=>visit('/')}/>
      <Row title="RSS 구독" icon={Rss} external onPress={()=>visit('/rss.xml')}/>
      <Row title="Atom 구독" icon={Rss} external onPress={()=>visit('/atom.xml')}/>
    </View>
  </View>
}
