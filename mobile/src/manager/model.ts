export type Section = 'write' | 'posts' | 'trash' | 'about' | 'profile'

export type Post = {
  id: string
  title: string
  body: string
  category: string
  published: string
  pinned: boolean
  draft: boolean
  description: string
  image: string
  tags: string[]
  deletedAt: string | null
}

export type Owner = {
  posts: Post[]
  trash: Post[]
  about: string
  profile: { name: string; bio: string; avatar: string; links?: string[] }
}

// Use the three topics from the blog introduction even before the first post.
export function categoryOptions(owner: Pick<Owner, 'posts' | 'trash'>, current: string) {
  const choices = new Set(['개발', '일상', '노트'])
  for (const post of [...owner.posts, ...owner.trash]) {
    const name = post.category?.trim()
    if (name) choices.add(name)
  }
  if (current.trim()) choices.add(current.trim())
  return [...choices]
}

export function seoulDay(date = new Date()) {
  return new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10)
}

export function formatDay(day: string) {
  return day.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')
}

export function editPost(item?: Post) {
  return {
    title: item?.title ?? '',
    body: item?.body ?? '',
    description: item?.description ?? '',
    category: item?.category ?? '',
    published: item?.published || seoulDay(),
    pinned: item?.pinned ?? false,
    image: item?.image ?? '',
    tags: item?.tags.join(', ') ?? '',
  }
}

function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}

// Hermes versions differ in how much of the URL API they support.
// The server performs the full URL parse and normalization on save.
function isPublicLink(value: string) {
  return /^https:\/\/[^\s/@?#\\]+(?:[/?#][^\s\\]*)?$/i.test(value)
}

export function preparePost(form: ReturnType<typeof editPost>, draft: boolean, id?: string) {
  const title = form.title.trim()
  const image = form.image.trim()
  const tags = [...new Set(form.tags.split(',').map(tag => tag.trim()).filter(Boolean))]
  const published = formatDay(form.published)
  const date = Date.parse(published + 'T00:00:00Z')
  check(!!title && !!form.body.trim(), '제목과 본문을 입력해 주세요.')
  check(Number.isFinite(date) && new Date(date).toISOString().slice(0, 10) === published,
    '게시일은 ' + seoulDay() + ' 형식으로 입력해 주세요.')
  check(tags.length <= 20 && tags.every(tag => [...tag].length <= 40),
    '태그는 20개까지, 각 태그는 40자까지 입력할 수 있어요.')
  check(!image || image.startsWith('/images/') || isPublicLink(image),
    '표지는 https:// 주소 또는 /images/ 경로를 입력해 주세요.')
  return {
    ...(id && { id }), ...form, title, draft, image, tags, published,
    description: form.description.trim(), category: form.category.trim(),
  }
}

export function prepareProfile(name: string, bio: string, rows: string[], avatar?: string | null) {
  const links = rows.map(row => row.trim()).filter(Boolean)
  check(!!name.trim(), '표시 이름을 입력해 주세요.')
  check(links.length <= 8 && links.every(isPublicLink), '공개 링크는 https:// 주소로 최대 8개까지 입력해 주세요.')
  // Omitting avatar preserves the old photo. Only null resets it.
  return { name: name.trim(), bio, links, ...(avatar !== undefined && { avatar }) }
}
