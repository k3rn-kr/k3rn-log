import React, {useMemo, useRef, useState} from 'react'
import {Share, Text, View} from 'react-native'
import {Image} from 'expo-image'
import {ArrowDown, ArrowUp, ChevronDown, ChevronUp, ListTree, Share2} from 'lucide-react-native'
import {Markdown} from './Markdown'
import Comments from './Comments'
import {absolute,excerpt,Filter,Post,User} from './model'
import {fonts, usePalette} from './theme'
import {Action,Choice,css,Tap} from './ui'

export default function Reader({post:p,user,posts,onLogin,jump,read,browse}:{
  post:Post;user:User|null;posts:Post[];onLogin:()=>void;jump:(y:number)=>void;read:(p:Post)=>void;browse:(f:Filter)=>void
}){
  const c=usePalette()
  const [expanded,toggle]=useState(false)
  const offsets=useRef<Record<number,number>>({})
  const start=useRef(0)
  const pos=posts.indexOf(p)
  const headings=useMemo(()=>{
    let fence=''
    return p.body.split('\n').flatMap((v,i)=>{
      const delimiter=v.match(/^ {0,3}(\x60{3,}|~{3,})/)?.[1]
      if(delimiter && (!fence || delimiter[0]===fence[0])){ fence=fence?'':delimiter;return [] }
      const m=!fence&&v.match(/^ {0,3}(#{1,6})\s+(.+)$/)
      return m?[{level:m[1].length,title:excerpt(m[2]),i}]:[]
    })
  },[p.body])
  return <View style={css.page}>
    <View style={{gap:12}}>
      {!!p.category&&<Tap onPress={()=>browse({category:p.category})}><Text style={[css.label,{color:c.accent}]}>{p.category}</Text></Tap>}
      <Text selectable accessibilityRole="header" style={[css.title,{fontSize:29,lineHeight:39,color:c.text}]}>{p.title}</Text>
      <Text style={[css.note,{color:c.muted}]}>{p.published.replace(/-/g,'. ')}    ·    {Math.max(1,Math.ceil(excerpt(p.body).length/500))}분 읽기</Text>
      {!!p.description&&<Text selectable style={[css.body,{color:c.muted}]}>{p.description}</Text>}
    </View>
    {!!p.image&&<Image source={{uri:absolute(p.image)}} style={{width:'100%',aspectRatio:1.8,borderRadius:18}}/>}
    {headings.length>1&&<View style={{backgroundColor:c.soft,borderRadius:16,paddingHorizontal:15,paddingVertical:6}}>
      <Tap onPress={()=>toggle(!expanded)} label="글 목차" style={{...css.row,minHeight:44}}>
        <ListTree color={c.accent} size={20}/>
        <Text style={[css.label,css.flex,{color:c.text}]}>목차</Text>
        {expanded?<ChevronUp size={18} color={c.muted}/>:<ChevronDown size={18} color={c.muted}/>}
      </Tap>
      {expanded&&headings.map(({i,title,level})=><Tap key={i} onPress={()=>jump(start.current+(offsets.current[i]||0)-12)}
        style={{paddingLeft:Math.max(0,level-2)*12,minHeight:44,justifyContent:'center'}}>
        <Text style={[css.note,{color:c.accent}]}>{title}</Text>
      </Tap>)}
    </View>}
    <View onLayout={e=>start.current=e.nativeEvent.layout.y}>
      <Markdown source={p.body} onHeading={(i,y)=>offsets.current[i]=y}/>
    </View>
    <View style={{...css.row,flexWrap:'wrap',gap:8}}>
      {p.tags.map(t=><Choice key={t} title={'#'+t} onPress={()=>browse({tag:t})}/>)}
      <Action icon={Share2} label="공유" onPress={()=>void Share.share({title:p.title,message:p.title+'\n'+absolute(p.url)}).catch(()=>{})}/>
    </View>
    <View style={{borderTopWidth:1,borderTopColor:c.line,paddingTop:18}}>
      <Comments key={p.url} user={user} post={p} onLogin={onLogin}/>
    </View>
    {posts.length>1&&<View style={{backgroundColor:c.surface,borderRadius:18}}>
      {[pos-1,pos+1].map((i,index)=>{
        const item=posts[i]
        const Icon=index===0?ArrowUp:ArrowDown
        return item?<Tap key={item.id} onPress={()=>read(item)} style={{...css.row,padding:16}}>
          <Icon color={c.muted} size={16}/><Text style={[css.note,{color:c.muted}]}>{index?'이전 글':'다음 글'}</Text>
          <Text numberOfLines={2} style={[css.label,css.flex,{fontFamily:fonts.medium,color:c.text}]}>{item.title}</Text>
        </Tap>:null
      })}
    </View>}
  </View>
}
