import test from 'node:test'
import assert from 'node:assert/strict'
import {categoryOptions, editPost, seoulDay, preparePost, prepareProfile} from '../src/manager/model.ts'

test('카테고리 기본값은 새 블로그에도 보이고 사용한 분류는 한 번씩만 나타난다',()=>{
  const empty={posts:[],trash:[]}
  assert.deepEqual(categoryOptions(empty,''),['개발','일상','노트'])
  const owner={
    posts:[{category:' 일상 '},{category:' 하늘 '},{category:''},{category:'하늘'},{category:'사진',draft:true}],
    trash:[{category:'산책'},{category:'사진'},{category:'  '}],
  }
  assert.deepEqual(categoryOptions(owner,'여행'),['개발','일상','노트','하늘','사진','산책','여행'])
  assert.deepEqual(categoryOptions(owner,'사진'),['개발','일상','노트','하늘','사진','산책'])
})

test('초안과 발행 글의 기존 카테고리를 유지하고 미분류로 변경할 수 있다',()=>{
  const saved = {...editPost(),title:'제목',body:'본문',category:'  사진 산책  '}
  const draft = preparePost(saved,true)
  assert.equal(draft.category,'사진 산책')
  const form = editPost(draft)
  assert.equal(preparePost(form,false).category,'사진 산책')
  assert.equal(preparePost({...form,category:''},false).category,'')
})

test('new posts follow the Seoul date including year rollover',()=>{
  assert.equal(seoulDay(new Date('2026-12-31T14:59:59Z')),'2026-12-31')
  assert.equal(seoulDay(new Date('2026-12-31T15:00:00Z')),'2027-01-01')
})
const form={...editPost(),title:' 제목 ',body:'한글\n문단',published:'20280229',tags:'앱, 글, 앱, , ',image:'/images/cat.webp',pinned:true}
test('edit keeps existing ID, draft and pin while deduplicating tags',()=>{
  const output=preparePost(form,true,'stable-entry')
  assert.deepEqual(output.tags,['앱','글'])
  assert.equal(output.published,'2028-02-29')
  assert.equal(output.body,form.body)
  assert.equal(output.title,'제목')
  assert.equal(output.pinned,true)
  assert.equal(output.draft,true)
  assert.equal(output.id,'stable-entry')
  assert.ok(!('id' in preparePost(form,false)))
})
test('reject invalid dates and oversized tag lists',()=>{
  for(const patch of [{title:' '},{body:''},{published:'20290229'},{tags:'글'.repeat(41)},{tags:Array.from({length:21},(_,i)=>i).join(',')},{image:'http://example.org/a'}]){
    assert.throws(()=>preparePost({...form,...patch},false))
  }
})
test('editing other fields preserves existing avatar unless explicitly reset',()=>{
  const before=prepareProfile(' k3rn ','기록',[' ','https://open.spotify.com/user/k3rn '])
  assert.deepEqual(before,{name:'k3rn',bio:'기록',links:['https://open.spotify.com/user/k3rn']})
  assert.equal(prepareProfile('k3rn','',[],null).avatar,null)
  assert.throws(()=>prepareProfile('k3rn','',['https://a'].concat(Array(8).fill('https://b'))))
  assert.throws(()=>prepareProfile('k3rn','',['ftp://example.org/']))
})
