import {test} from 'node:test'
import assert from 'node:assert/strict'
import {absolute, matches, ordered, excerpt, socialName} from '../src/model.ts'

const posts=[
  {id:'first',title:'처음 쓴 글',category:'개발',tags:['앱','블로그'],description:'메모',body:'React Native로 만드는 기록',published:'2026-10-12',pinned:true},
  {id:'second',title:'읽은 책',category:'일상',tags:['책'],description:'블로그',body:'두 번째',published:'2026-11-01',pinned:false},
  {id:'third',title:'작업 기록',category:'개발',tags:[],description:'React',body:'',published:'2026-09-30',pinned:false}
]
const ids=rows=>rows.map(p=>p.id)

test('home keeps pinned posts first without changing archive order',()=>{
  assert.deepEqual(ids(ordered(posts)),['first','second','third'])
  assert.deepEqual(ids(ordered(posts,false)),['second','first','third'])
  assert.deepEqual(ids(posts),['first','second','third'])
})
test('search handles normalized Korean, multiple terms, and case across fields',()=>{
  assert.deepEqual(ids(matches(posts,{query:'  react  블로그 '.normalize('NFD')})),['first'])
  assert.deepEqual(ids(matches(posts,{query:'블로그'})),['first','second'])
  assert.deepEqual(ids(matches(posts,{query:'메모 앱'})),['first'])
})
test('category, tag and text filters work together and clear',()=>{
  assert.deepEqual(ids(matches(posts,{query:'react',category:'개발',tag:'앱'})),['first'])
  assert.equal(matches(posts,{tag:'책',category:'개발'}).length,0)
  assert.equal(matches(posts,{}).length,3)
  assert.equal(matches([],{}).length,0)
})
test('site-relative post and image paths open against the blog',()=>{
  assert.equal(absolute('/posts/안녕/'),'https://k3rn.c01.kr/posts/안녕/')
  assert.equal(absolute('images/cat.webp'),'https://k3rn.c01.kr/images/cat.webp')
  assert.equal(absolute('https://example.org/p'),'https://example.org/p')
  assert.equal(absolute('mailto:me@example.org'),'mailto:me@example.org')
  for (const s of ['','//example.org','file:///x','data:,','javascript:void(0)']) assert.equal(absolute(s),'')
})
test('summaries retain link labels, omit images and formatting',()=>{
  assert.equal(excerpt('# 인사\n**오늘** [읽기](/a) ![그림](/b.jpg)'),'인사 오늘 읽기')
})
test('profile links recognize real service domains',()=>{
  assert.equal(socialName('https://open.spotify.com/user/123'),'Spotify')
  assert.equal(socialName('https://github.com/person'),'GitHub')
  assert.equal(socialName('https://othergithub.com/person'),'othergithub.com')
})
