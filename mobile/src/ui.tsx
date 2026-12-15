import React, {useState} from 'react'
import {Pressable, Text, View, StyleSheet, ViewStyle} from 'react-native'
import {Image} from 'expo-image'
import {ChevronRight, type LucideIcon} from 'lucide-react-native'
import {absolute} from './model'
import {fonts, usePalette} from './theme'
export {Action, Field} from './manager/controls'

export const css=StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:10},
  title:{fontSize:26,letterSpacing:-.7,lineHeight:35,fontFamily:fonts.bold},
  sub:{fontSize:20,letterSpacing:-.4,lineHeight:28,fontFamily:fonts.bold},
  label:{fontSize:16,letterSpacing:-.15,lineHeight:23,fontFamily:fonts.medium},
  body:{fontSize:16,letterSpacing:-.15,lineHeight:26,fontFamily:fonts.regular},
  note:{fontSize:14,lineHeight:21,fontFamily:fonts.regular},
  tiny:{fontSize:12,lineHeight:17,fontFamily:fonts.medium},
  card:{borderRadius:22,padding:20,gap:14},
  page:{paddingHorizontal:20,paddingBottom:40,gap:22},
  flex:{flex:1},
})
export function Tap({children,onPress,label,style,selected,role='button'}:React.PropsWithChildren<{
  onPress:()=>void;label?:string;style?:ViewStyle;selected?:boolean;role?:'tab'|'button'|'link'
}>){
  return <Pressable accessibilityLabel={label} accessibilityRole={role} accessibilityState={{selected}} onPress={onPress}
    style={({pressed})=>[style,pressed&&{opacity:.64}]}>{children}</Pressable>
}
export function IconButton({icon:Icon,onPress,label,color,backgroundColor}:{
  icon:LucideIcon;onPress:()=>void;label:string;color?:string;backgroundColor?:string
}){
  const c=usePalette()
  return <Tap onPress={onPress} label={label} style={{width:44,height:44,alignItems:'center',justifyContent:'center',borderRadius:22,backgroundColor}}>
    <Icon size={22} color={color||c.text} strokeWidth={1.85}/>
  </Tap>
}
export function Avatar({src,size=56}:{src:string;size?:number}){
  const [error,set]=useState(false)
  return <Image source={error||!src||src==='/images/cat.webp'?require('../assets/cat.webp'):{uri:absolute(src)}}
    onError={()=>set(true)} style={{width:size,height:size,borderRadius:size/2}}/>
}
export function Row({icon:Icon,title,onPress,detail,external,danger=false}:{
  icon:LucideIcon;title:string;onPress:()=>void;detail?:string;external?:boolean;danger?:boolean
}){
  const c=usePalette()
  return <Tap onPress={onPress} role={external?'link':'button'} style={{...css.row,gap:14,minHeight:55,paddingHorizontal:18}}>
    <Icon color={danger?c.danger:c.accent} strokeWidth={1.8} size={21}/>
    <Text style={[css.label,css.flex,{color:danger?c.danger:c.text}]}>{title}</Text>
    {detail&&<Text style={[css.note,{color:c.muted}]}>{detail}</Text>}
    <ChevronRight size={18} color={c.faint}/>
  </Tap>
}
export function Choice({title,onPress,active}:{title:string;onPress:()=>void;active?:boolean}){
  const c=usePalette()
  return <Tap onPress={onPress} selected={!!active} style={{justifyContent:'center',minHeight:42,paddingHorizontal:16,borderRadius:22,backgroundColor:active?c.accent:c.soft}}>
    <Text style={[css.note,{fontFamily:fonts.medium,color:active?c.surface:c.text}]}>{title}</Text>
  </Tap>
}
