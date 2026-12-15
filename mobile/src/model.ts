export type User = {id: number; username: string; role: 'admin' | 'member'}
export type Profile = {name:string; bio:string; avatar:string; links:string[]}
export type Post = {
  id:string; title:string; description:string; url:string; image:string;
  body:string; category:string; tags:string[]; pinned:boolean; published:string
}
export type Blog = {profile:Profile; about:string; posts:Post[]}
export type Reply = {id:number; username:string; role:string; text:string; createdAt:string; canDelete:boolean}
export type ManagerPage = 'write' | 'posts' | 'trash' | 'about' | 'profile'
export type Filter = {query?:string; category?:string; tag?:string}
export const domain = 'https://k3rn.c01.kr'
export function absolute(path:string) {
  if (!path || !path.trim() || /^(?:\/\/|\\)/.test(path.trim())) return ''
  if (/^[a-z][\w+.-]*:/i.test(path.trim())) return /^https?:\/\/|^mailto:/i.test(path.trim()) ? path.trim() : ''
  return domain + '/' + path.trim().replace(/^\/+/, '')
}
export function matches(posts:Post[], filter:Filter) {
  const words = filter.query?.trim().normalize().toLowerCase().split(/\s+/) || []
  return posts.filter(p=>{
    if (filter.category && p.category!==filter.category) return false
    if (filter.tag && !p.tags.includes(filter.tag)) return false
    if (!words.length) return true
    const text=[p.title,p.description,p.category,...p.tags,p.body].join(' ').normalize().toLowerCase()
    return words.every(word=>text.includes(word))
  })
}
export function ordered(posts:Post[], pin=true) {
  return posts.slice().sort((a,b)=>(pin && (Number(!!b.pinned)-Number(!!a.pinned))) || b.published.localeCompare(a.published))
}
export function excerpt(s:string) {
  return s.replace(/!\[[^\]]*]\([^)]*\)/g,'').replace(/\[([^\]]+)]\([^)]*\)/g,'$1')
    .replace(/^[\s#>*+-]+/gm,' ').replace(/[*_\x60~]/g,'').replace(/\s+/g,' ').trim()
}
export function socialName(href:string) {
  const host = href.split('/')[2]?.replace(/^www\./,'') || href
  const services:Record<string,string>={'spotify.com':'Spotify','github.com':'GitHub','instagram.com':'Instagram','x.com':'X','twitter.com':'X','youtube.com':'YouTube','youtu.be':'YouTube','soundcloud.com':'SoundCloud','discord.gg':'Discord','discord.com':'Discord','threads.net':'Threads','linkedin.com':'LinkedIn','bsky.app':'Bluesky','twitch.tv':'Twitch'}
  return services[Object.keys(services).find(s=>host===s || host.endsWith('.'+s))||''] || host
}
