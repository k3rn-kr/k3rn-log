import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { json } from "node:stream/consumers";
import { test } from "node:test";
import { testDb } from "./test-db.mjs";
import { importProfile } from "../scripts/editor.mjs";
import { importPosts } from "../scripts/posts.mjs";
import { createBlog } from "../scripts/app.mjs";

const profile = { name: "테스트", bio: "블로그", links: [], avatar: "/images/cat.webp" };
const about = "# 소개\n임시 블로그입니다.\n";
const post = "/posts/one/";
const commentsAt = (path) => "/api/comments?post=" + encodeURIComponent(path);

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}

async function fixture(t, extraFiles = {}) {
  const root = await mkdtemp(join(tmpdir(), "k3rn-http-"));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  const files = {
    "dist/index.html": '<main id="swup-container"><div id="content-wrapper"><div id="post-list"></div></div></main>',
    "dist/about/index.html": '<main id="swup-container"><div id="content-wrapper"><div class="prose"></div></div></main>',
    "dist/archive/index.html": "", "dist/categories/index.html": "", "dist/tags/index.html": "",
    "dist/rss/index.html": "", "dist/atom/index.html": "",
    "dist/404.html": "없는 페이지",
    "dist/posts/one/index.html": "공개 글",
    "shirones/profile.json": JSON.stringify(profile),
    "shirones/content/spec/about.md": about,
    "shirones/content/posts/one.md": "---\ntitle: 공개 글\n---\n본문",
    ".blog-trash/1760000000000-abcdef123456/old.md": "---\ntitle: 이전 글\n---\n본문",
    ...extraFiles,
  };
  for (const [path, content] of Object.entries(files)) {
    const file = join(root, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  const db = await testDb(t);
  await importProfile(root,db);
  await importPosts(root,db);
  const { server, local } = await createBlog(root, db);
  t.after(async () => {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    if (local.listening) await new Promise((resolve) => local.close(resolve));
  });
  return { blog: await listen(server), setup: await listen(local), local };
}

async function request(origin, path, { cookie, body, status = 200 } = {}) {
  const headers = cookie ? { cookie } : {};
  if (body) Object.assign(headers, { origin, "content-type": "application/json" });
  const response = await fetch(origin + path, {
    method: body ? "POST" : "GET",
    body: JSON.stringify(body),
    headers,
    redirect: "error",
  });
  const data = await response.json();
  assert.equal(response.status, status, path + " " + (data.error ?? ""));
  if (status >= 400) assert.ok(data.error);
  const setCookie = response.headers.get("set-cookie");
  return { ...data, cookie: setCookie?.split(";")[0], setCookie };
}

// Node fetch adds Sec-Fetch-Mode, so use a plain HTTP client for native requests.
async function native(blog, path, { token, body, headers, status = 200 } = {}) {
  const req = httpRequest(blog + path, {
    method: body ? "POST" : "GET",
    headers: {
      "X-K3rn-App": "native",
      ...(token && { Authorization: "Bearer " + token }),
      ...(body && { "Content-Type": "application/json" }),
      ...headers,
    },
  });
  req.end(JSON.stringify(body));
  const [res] = await once(req, "response");
  const data = await json(res);
  assert.equal(res.statusCode, status, path + " " + (data.error ?? ""));
  assert.equal(res.headers["set-cookie"], undefined);
  return data;
}

test("독립된 설정 서버에서 활성화한 관리자와 회원의 댓글·글 관리 권한을 구분한다", async (t) => {
  const { blog, setup, local } = await fixture(t);
  const credentials = { username: "첫회원", password: "가입 테스트 비밀번호" };
  const joined = await request(blog, "/api/register", { body: credentials });
  assert.equal(joined.token, undefined);
  assert.equal(joined.user.role, "member");
  assert.match(joined.setCookie, /HttpOnly/);
  assert.deepEqual((await request(blog, "/api/me", { cookie: joined.cookie })).user, joined.user);
  const member = await request(blog, "/api/login", { body: credentials, cookie: joined.cookie });
  assert.equal(member.token, undefined);
  assert.deepEqual(member.user, joined.user);
  assert.notEqual(member.cookie, joined.cookie);
  assert.equal((await request(blog, "/api/me", { cookie: joined.cookie })).user, null);
  const other = await request(blog, "/api/register", {
    body: { username: "다른회원", password: "두 번째 테스트 비밀번호" },
  });

  const comment = { post, text: "첫 댓글" };
  await request(blog, "/api/comments", { body: comment, status: 401 });
  const added = await request(blog, "/api/comments", { cookie: member.cookie, body: comment });
  const [first] = added.comments;
  assert.equal(first.username, credentials.username);
  assert.equal(first.canDelete, true);
  const publicList = await request(blog, commentsAt(post));
  assert.deepEqual(publicList.comments, [{ ...first, canDelete: false }]);
  const deletion = { post, id: first.id };
  await request(blog, "/api/comments/delete", { cookie: other.cookie, body: deletion, status: 403 });
  const removed = await request(blog, "/api/comments/delete", { cookie: member.cookie, body: deletion });
  assert.deepEqual(removed.comments, []);
  await request(blog, "/api/owner/about", { cookie: member.cookie, body: { about: "수정" }, status: 403 });

  const owner = await request(setup, "/setup", { body: { password: "관리자 설정용 테스트 비밀번호" } });
  assert.equal(local.listening, false);
  assert.equal(owner.user.role, "admin");
  assert.equal(owner.user.username, "k3rn");
  const state = await request(blog, "/api/owner/state", { cookie: owner.cookie });
  assert.deepEqual(state.profile, profile);
  assert.equal(state.about, about);
  assert.equal(state.posts[0].title, "공개 글");
  assert.equal(state.trash[0].title, "이전 글");
  await request(blog, "/api/owner/delete", {
    cookie: member.cookie, body: { id: state.posts[0].id }, status: 403,
  });
  await request(blog, "/api/comments", { cookie: other.cookie, body: comment });
  const reply = await request(blog, "/api/comments", {
    cookie: owner.cookie, body: { post, text: "답글" },
  });
  assert.deepEqual(reply.comments.map((c) => [c.role, c.canDelete]), [["member", true], ["admin", true]]);
  const moderated = await request(blog, "/api/comments/delete", {
    cookie: owner.cookie, body: { post, id: reply.comments[0].id },
  });
  assert.deepEqual(moderated.comments, [reply.comments[1]]);

  const logout = await request(blog, "/api/logout", { cookie: owner.cookie, body: {} });
  assert.equal(logout.user, null);
  assert.match(logout.setCookie, /Max-Age=0/);
  await request(blog, "/api/owner/state", { cookie: owner.cookie, status: 401 });
  assert.equal((await request(blog, "/api/me", { cookie: owner.cookie })).user, null);
  const page = await fetch(blog + post);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /공개 글/);
  assert.equal((await request(blog, commentsAt(post))).comments[0].text, "답글");
  for (const path of ["/", "/posts/old/", "/posts/missing/"]) {
    await request(blog, commentsAt(path), { status: 404 });
  }
});

test("관리자 웹 글쓰기와 발행, 수정, 삭제, 복원은 빌드 없이 반영된다", async (t) => {
  const { blog, setup } = await fixture(t);
  const { cookie } = await request(setup, "/setup", { body: { password: "테스트 관리자의 새로운 비밀번호" } });
  const write = (body, action="post") => request(blog, "/api/owner/" + action, { cookie, body });
  const read = async (path) => (await fetch(blog + path)).text();
  const manage = await fetch(blog + "/manage/", { headers: { cookie } });
  const html = await manage.text();
  assert.match(html, /<select id="post-category" name="category">/);
  assert.match(html, /<option value="">미분류<\/option>/);
  assert.match(html, /<input id="category-name"[^>]*maxlength="50"[^>]*disabled/);
  const draft = {
    title: "첫 눈 소식", body: "**반가워요**", description: "겨울 기록", image: "", tags: ["겨울"],
    category: "일상", published: "2026-12-15", draft: true, pinned: false,
  };
  await request(blog, "/api/owner/post", {body: draft, status:401});
  const state = await write(draft);
  const { id, url } = state.posts.find(p => p.title === draft.title);
  assert.equal(state.posts.find(p => p.id === id).category, "일상");
  assert.equal((await fetch(blog + url)).status,404);
  assert.doesNotMatch(await read("/rss.xml"), /첫 눈 소식/);
  assert.doesNotMatch(await read("/"), /첫 눈 소식/);
  const published = await write({...draft, id, draft:false});
  assert.equal(published.posts.filter(p=>p.id===id).length,1);
  assert.match(await read("/"), /첫 눈 소식/);
  assert.match(await read(url), /<strong>반가워요<\/strong>/);
  assert.match(await read("/rss.xml"), /첫 눈 소식/);
  const edited = await write({...draft,id,title:"수정한 제목",category:"  사진 산책  ",draft:false});
  assert.equal(edited.posts.find(p=>p.id===id).url,url);
  const categoryInApp = async () => (await request(blog, "/api/mobile")).posts.find(p=>p.id===id).category;
  assert.equal(await categoryInApp(), "사진 산책");
  await write({...draft,id,title:"수정한 제목",category:"",draft:false});
  assert.equal(await categoryInApp(), "");
  assert.match(await read(url), /수정한 제목/);
  await write({id},"delete");
  assert.equal((await fetch(blog + url)).status,404);
  assert.doesNotMatch(await read("/atom.xml"), /수정한 제목/);
  await write({id},"restore");
  assert.match(await read(url), /수정한 제목/);
  await write({about:"# 새로운 소개"},"about");
  assert.match(await read("/about/"), /새로운 소개/);
});

test("앱에는 웹과 같은 공개 글만 표시하고, 관리자 변경을 즉시 반영한다", async (t) => {
  const { blog, setup } = await fixture(t, {
    "shirones/content/posts/hidden.md": "---\nhidden: true\n---\n숨김 본문",
    "shirones/content/posts/draft.md": "---\ndraft: true\n---\n초안 본문",
  });
  const credentials = { username: "k3rn", password: "관리자 앱 설정용 비밀번호" };
  await request(setup, "/setup", { body: { password: credentials.password } });
  const { user, token } = await native(blog, "/api/login", { body: credentials });
  assert.equal(user.role, "admin");
  assert.match(token, /^[\w-]{43}$/);
  const state = await native(blog, "/api/owner/state", { token });
  assert.equal(state.posts.length, 3);
  assert.equal(state.trash.length, 1);
  const { id, published } = state.posts.find(item => item.url === post);
  const expected = {
    profile, about, posts: [{
      id, published, url: post, title: "공개 글", description: "", category: "",
      tags: [], pinned: false, image: "", body: "본문",
    }],
  };
  assert.deepEqual(await native(blog, "/api/mobile"), expected);
  assert.deepEqual(await native(blog, "/api/mobile", { token }), expected);
  const write = (action, body) => native(blog, "/api/owner/" + action, { token, body });
  const preview = await write("preview", { about: "**내용**" });
  assert.match(preview.html, /<strong>내용<\/strong>/);
  await write("delete", { id });
  assert.deepEqual((await native(blog, "/api/mobile")).posts, []);
  await write("restore", { id });
  await write("about", { about: "# 앱 소개" });
  const nextProfile = { ...profile, links: ["https://example.com/"] };
  await write("profile", { name: profile.name, bio: profile.bio, links: nextProfile.links });
  const updated = { ...expected.posts[0], body: "**새 본문**", tags: ["겨울"], pinned: true };
  await write("post", { ...updated, draft: false });
  assert.deepEqual(await native(blog, "/api/mobile"), { profile: nextProfile, about: "# 앱 소개", posts: [updated] });
  await write("post", { ...updated, draft: true });
  assert.deepEqual((await native(blog, "/api/mobile")).posts, []);
});

test("앱 회원은 토큰으로 댓글을 관리하고, 웹은 기존 쿠키와 출처 규칙을 유지한다", async (t) => {
  const { blog } = await fixture(t);
  const body = { username: "앱회원", password: "가입 테스트 비밀번호" };
  const joined = await native(blog, "/api/register", { body });
  assert.equal(joined.user.role, "member");
  assert.match(joined.token, /^[\w-]{43}$/);
  const { user, token } = await native(blog, "/api/login", { body, token: joined.token });
  const me = options => native(blog, "/api/me", options);
  assert.deepEqual(await me({ token: joined.token }), { user: null });
  assert.deepEqual(await me({ token }), { user });
  await native(blog, "/api/owner/state", { token, status: 403 });
  const comment = { post, text: "앱 댓글" };
  const added = await native(blog, "/api/comments", { token, body: comment });
  assert.equal(added.comments[0].canDelete, true);
  assert.deepEqual(await native(blog, commentsAt(post), { token }), added);
  const result = await native(blog, "/api/comments/delete", { token, body: { post, id: added.comments[0].id } });
  assert.deepEqual(result.comments, []);

  for (const headers of [{ Origin: blog }, { "Sec-Fetch-Mode": "cors" }, { Referer: blog }]) {
    assert.deepEqual(await me({ token, headers }), { user: null });
  }
  for (const headers of [{ Origin: "https://example.com" }, { "Sec-Fetch-Site": "same-origin" }]) {
    await native(blog, "/api/login", { body, headers, status: 403 });
  }
  const web = await fetch(blog + "/api/login", {
    method: "POST", body: JSON.stringify(body),
    headers: { Origin: blog, "X-K3rn-App": "native", "Content-Type": "application/json" },
  });
  assert.deepEqual(await web.json(), { user });
  const cookie = web.headers.get("set-cookie").split(";")[0];
  assert.deepEqual(await me({ headers: { cookie } }), { user: null });
  await native(blog, "/api/comments", { headers: { cookie }, body: comment, status: 401 });
  assert.deepEqual(await native(blog, "/api/logout", { token, body: {} }), { user: null });
  assert.deepEqual(await me({ token }), { user: null });
  assert.deepEqual((await request(blog, "/api/me", { cookie })).user, user);
});
