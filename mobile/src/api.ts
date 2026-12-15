import * as SecureStore from 'expo-secure-store'
import {Alert, Linking, Platform} from 'react-native'
import {absolute,domain,User} from './model'
export {absolute}

const native=Platform.OS!=='web'
const key='kr.c01.k3rn.session'
let token:string|null=null
let expired:(()=>void)|undefined
export function onExpired(cb?:()=>void){expired=cb}
async function clear(){
  token=null
  if(native) await SecureStore.deleteItemAsync(key)
}
export async function api<T>(path:string,body?:unknown):Promise<T> {
  if(!path.startsWith('/api/')) throw new Error('잘못된 요청 경로예요.')
  const headers:Record<string,string>={Accept:'application/json'}
  const current=token
  if(native) {
    headers['X-K3rn-App']='native'
    if(current && path!=='/api/mobile') headers.Authorization='Bearer '+current
  }
  if(body!==undefined) headers['Content-Type']='application/json'
  const abort=new AbortController()
  const timer=setTimeout(()=>abort.abort(),path.endsWith('/profile')?60000:22000)
  let response:Response
  let result
  try {
    response=await fetch((native?domain:'')+path,{
      method:body===undefined?'GET':'POST',headers,signal:abort.signal,
      credentials:native?'omit':'same-origin',body:JSON.stringify(body)
    })
    if(!response.headers.get('content-type')?.includes('application/json')) throw new Error('format')
    result=await response.json()
  } catch(e) {
    if(abort.signal.aborted) throw new Error('응답이 늦어지고 있어요. 잠시 후 다시 시도해 주세요.')
    if(e instanceof Error && e.message==='format') throw new Error('블로그 응답을 읽을 수 없어요. 잠시 후 다시 시도해 주세요.')
    throw new Error('블로그에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.')
  } finally {clearTimeout(timer)}
  if(!response.ok){
    if(response.status===401 && current===token && !['/api/login','/api/register'].includes(path)){
      await clear().catch(()=>{})
      expired?.()
    }
    throw new Error(result.error || '요청을 처리하지 못했어요.')
  }
  return result as T
}
export async function restore(){
  if(native) token=await SecureStore.getItemAsync(key)
  if(native && !token) return null
  const {user}=await api<{user:User|null}>('/api/me')
  if(!user) await clear()
  return user
}
export async function authenticate(signup:boolean,username:string,password:string) {
  const result=await api<{user:User;token?:string}>(signup?'/api/register':'/api/login',{username:username.trim(),password})
  if(native){
    if(!result.token) throw new Error('로그인 정보를 받지 못했어요. 다시 시도해 주세요.')
    await SecureStore.setItemAsync(key,result.token,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY})
    token=result.token
  }
  return result.user
}
export async function logout(){
  try { await api('/api/logout',{}) } finally {await clear()}
}
export function visit(path:string) {
  const url=absolute(path)
  if(url) void Linking.openURL(url).catch(()=>Alert.alert('이 링크를 열 수 없어요.'))
}
