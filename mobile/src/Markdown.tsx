import React, {createContext, useContext, useMemo, useState} from 'react'
import {Platform, Pressable, ScrollView, Text, TextStyle, View} from 'react-native'
import {Image} from 'expo-image'
import MarkdownIt from 'markdown-it'
import {absolute, visit} from './api'
import {fonts, usePalette} from './theme'

const parser = new MarkdownIt({html:false})
type Token=ReturnType<typeof parser.parse>[number]
type Node={t:Token; items:Node[]}
function tree(tokens:Token[]) {
  const root:Node[]=[]
  const stack=[root]
  for(const t of tokens){
    if(t.nesting<0){ if(stack.length>1) stack.pop(); continue }
    const n={t,items:t.children?tree(t.children):[] as Node[]}
    stack[stack.length-1].push(n)
    if(t.nesting>0) stack.push(n.items)
  }
  return root
}
const mono=Platform.select({ios:'Menlo',android:'monospace',default:'monospace'})
export const OpenLink=createContext<(url:string)=>void>(visit)
function Picture({src,alt}:{src:string;alt:string}){
  const [ratio,setRatio]=useState(1.7)
  const [fail,setFail]=useState(false)
  const c=usePalette()
  if(!/^https:\/\//i.test(src)||fail) return alt?<Text style={{color:c.muted}}>{alt}</Text>:null
  return <Pressable accessibilityRole="imagebutton" accessibilityLabel={alt||'원본 이미지'} onPress={()=>visit(src)}>
    <Image source={{uri:src}} contentFit="contain" onError={()=>setFail(true)}
      onLoad={({source:s})=>{if(s.width && s.height) setRatio(s.width/s.height)}}
      style={{borderRadius:12,backgroundColor:c.soft,aspectRatio:ratio,width:'100%'}} />
  </Pressable>
}

export function Markdown({source,onHeading}:{source:string;onHeading?:(line:number,y:number)=>void}){
  const nodes = useMemo(()=>tree(parser.parse(source,{})),[source])
  const c=usePalette()
  const open=useContext(OpenLink)
  function inline(nodes:Node[], base:TextStyle){
    const rows:React.ReactNode[]=[]
    let parts:React.ReactNode[]=[]
    function flush(){
      if(!parts.length) return
      rows.push(<Text key={rows.length} selectable style={base}>{parts}</Text>)
      parts=[]
    }
    function walk(children:Node[],style:TextStyle={},href=''){
      for(const {t,items} of children){
        if(t.type==='image'){
          flush()
          rows.push(<Picture key={rows.length} src={absolute(t.attrGet('src')||'')} alt={t.content}/>)
        }else if(t.nesting===1){
          const next={...style}
          if(t.tag==='strong') next.fontFamily=fonts.bold
          if(t.tag==='em') next.fontStyle='italic'
          if(t.tag==='s') next.textDecorationLine='line-through'
          if(t.tag==='a'){next.color=c.accent;next.textDecorationLine='underline'}
          walk(items,next,t.attrGet('href')||href)
        }else{
          const value=t.type==='softbreak'?' ':t.type==='hardbreak'?'\n':t.content
          const code=t.type==='code_inline'
          parts.push(<Text key={parts.length} style={[style,code&&{fontFamily:mono,backgroundColor:c.soft,color:c.accent,fontSize:14}]}
            accessibilityRole={href?'link':undefined} onPress={href?()=>open(href):undefined}>{value}</Text>)
        }
      }
    }
    walk(nodes); flush()
    return rows
  }
  const body:TextStyle={fontFamily:fonts.regular,fontSize:16,lineHeight:28,color:c.text,letterSpacing:-0.16}
  function block({t,items}:Node,i:number):React.ReactNode{
    if(t.tag==='hr') return <View key={i} style={{height:1,backgroundColor:c.line,marginVertical:6}}/>
    if(t.type==='fence'||t.type==='code_block'){
      return <ScrollView horizontal key={i} style={{backgroundColor:'#1C2437',borderRadius:12}} contentContainerStyle={{padding:16}}>
        <Text selectable style={{fontFamily:mono,fontSize:13,lineHeight:21,color:'#EDF1FF'}}>{t.content.replace(/\n$/,'')}</Text>
      </ScrollView>
    }
    if(t.tag==='table')return <ScrollView key={i} horizontal><View style={{borderWidth:1,borderColor:c.line,borderRadius:10,overflow:'hidden'}}>
      {items.flatMap(g=>g.items).map(({items:cells},row)=><View key={row} style={{flexDirection:'row',backgroundColor:row%2?c.surface:c.soft}}>
        {cells.map(({items},k)=><View key={k} style={{width:148,padding:10}}>{inline(items[0]?.items||[],{...body,fontSize:14,lineHeight:22,fontFamily:row?fonts.regular:fonts.bold})}</View>)}
      </View>)}
    </View></ScrollView>
    if(t.tag==='blockquote')return <View key={i} style={{borderLeftColor:c.accent,borderLeftWidth:3,backgroundColor:c.soft,padding:14,gap:10}}>{items.map(block)}</View>
    if(t.tag==='ol'||t.tag==='ul') return <View key={i} style={{gap:8}}>{items.map((n,k)=>
      <View key={k} style={{flexDirection:'row',gap:8}}>
        <Text style={[body,{color:c.accent,minWidth:14}]}>{t.tag==='ol'?Number(t.attrGet('start')??1)+k+'.':'•'}</Text>
        <View style={{flex:1,gap:8}}>{n.items.map(block)}</View>
      </View>)}</View>
    const h=t.type==='heading_open'?Number(t.tag[1]):0
    const size=h===1?25:h===2?22:18
    const style=h?{...body,fontFamily:fonts.bold,fontSize:size,lineHeight:size+9,letterSpacing:-.55}:body
    return <View key={i} style={{gap:10,marginTop:h&&i?12:0}} accessibilityRole={h?'header':undefined}
      onLayout={h&&onHeading?e=>onHeading(t.map?.[0]??i,e.nativeEvent.layout.y):undefined}>
      {inline(t.type==='inline'?items:items[0]?.items||[],style)}
    </View>
  }
  return <View style={{gap:16}}>{nodes.map(block)}</View>
}
