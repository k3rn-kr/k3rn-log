import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { draftPost, importPosts, loadPosts, setPostDeleted, sortPosts } from "../scripts/posts.mjs";
import { testDb } from "./test-db.mjs";

const original = "\uFEFF---\r\ntitle: '글: 하나'\r\ndescription: 설명\r\npublished: 2026-12-15\r\n"
  + "tags: [한글, 메모]\r\ncategory: 노트\r\npinned: true\r\nimage: /images/cat.webp\r\n"
  + "draft: true\r\nhidden: true\r\n---\r\n\r\n한글 **본문**\r\n";
const archive = ".blog-trash/1797296969716-1c8185332c4b";
const newer = ".blog-trash/1797296997913-cd2b2c8548d5";

async function fixture(t) {
  const db = await testDb(t);
  const root = await mkdtemp(join(tmpdir(), "k3rn-import-"));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  async function add(name, content = original) {
    const file = join(root, name.startsWith(".blog-trash/") ? "" : "shirones/content/posts", name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, content);
    return file;
  }
  return { db, root, add };
}

test("원문과 글 정보를 가져와 고정 글·발행일·삭제일 순으로 정렬한다", async (t) => {
  const { db, root, add } = await fixture(t);
  assert.deepEqual(await importPosts(root, db), []);
  const source = await add("내 글/index.mdx");
  await add("photo.webp");
  await add(".숨김/skip.md");
  await add("first-post.md", "---\npublished: 2026-12-16\n---\n새 글");
  await add("older.md", "---\npublished: 2022-12-31\n---\n이전 글");
  await add(archive + "/old.md");
  await add(newer + "/file.md");
  const rows = await importPosts(root, db);
  assert.deepEqual(rows.map((it) => it.sourcePath), ["내 글/index.mdx", "first-post.md", "older.md", "file.md", "old.md"]);
  const [first, second, , , last] = rows;
  assert.deepEqual(first, {
    _id: first.id, id: first.id, sourcePath: "내 글/index.mdx", source: original, url: "/posts/내-글/",
    title: "글: 하나", description: "설명", published: "2026-12-15", category: "노트",
    tags: ["한글", "메모"], pinned: true, image: "/images/cat.webp", draft: true, hidden: true,
    body: "\r\n한글 **본문**\r\n", deletedAt: null,
  });
  assert.equal(second.url, "/posts/first-post/");
  assert.equal(second.image, "");
  assert.equal(last.deletedAt, new Date(1797296969716).toISOString());
  assert.deepEqual(await loadPosts(db), rows);
  assert.deepEqual(await importPosts(root, db), rows);
  assert.equal(await readFile(source, "utf8"), original);
});

test("파일을 다시 가져올 때 수정본을 반영하고 DB의 삭제·복원 상태와 ID를 유지한다", async (t) => {
  const { db, root, add } = await fixture(t);
  const active = await add("one.md");
  const archived = await add(archive + "/two.md");
  const [one, two] = await importPosts(root, db);
  const deleted = await setPostDeleted(db, one.id, true);
  const restored = await setPostDeleted(db, two.id, false);
  assert.ok(Date.parse(deleted.deletedAt));
  assert.equal(restored.deletedAt, null);
  assert.equal(await readFile(active, "utf8"), original);
  assert.equal(await readFile(archived, "utf8"), original);
  await add("one.md", "수정한 본문");
  await add("new.md", "새 글");
  const rows = await importPosts(root, db);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.find((row) => row.id === two.id), restored);
  const edited = rows.find((row) => row.id === one.id);
  assert.equal(edited.body, "수정한 본문");
  assert.equal(edited.deletedAt, deleted.deletedAt);
  await assert.rejects(setPostDeleted(db, one.id, true), { statusCode: 409 });
  await assert.rejects(setPostDeleted(db, "a".repeat(43), false), { statusCode: 404 });
  await assert.rejects(setPostDeleted(db, "../two.md", false), { statusCode: 400 });
  await assert.rejects(setPostDeleted(db, one.id, "true"), { statusCode: 400 });
});

test("같은 주소의 이전 버전을 동시에 복원하면 하나만 성공한다", async (t) => {
  const { db, root, add } = await fixture(t);
  await add(archive + "/one.md", "버전 1");
  await add(newer + "/one.md", "버전 2");
  const rows = await importPosts(root, db);
  assert.notEqual(rows[0].id, rows[1].id);
  const results = await Promise.allSettled(rows.map((row) => setPostDeleted(db, row.id, false)));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.find((result) => result.status === "rejected").reason.statusCode, 409);
  const [restored, old] = await importPosts(root, db);
  assert.equal(restored.deletedAt, null);
  assert.ok(old.deletedAt);
  await setPostDeleted(db, restored.id, true);
  assert.equal((await setPostDeleted(db, old.id, false)).deletedAt, null);
  const latest = await importPosts(root, db);
  assert.equal(latest[0].id, old.id);
});

test("주소 충돌이나 잘못된 머리말은 기존 글을 덮어쓰지 않는다", async (t) => {
  const { db, root, add } = await fixture(t);
  await add("same.md");
  const before = await importPosts(root, db);
  await add("same.md", "수정");
  await add("same/index.md", "다른 글");
  await assert.rejects(importPosts(root, db), { statusCode: 409 });
  assert.deepEqual(await loadPosts(db), before);
  await add("same/index.md", "---\ntitle: [오류\n---\n");
  await assert.rejects(importPosts(root, db), { statusCode: 400 });
  assert.deepEqual(await loadPosts(db), before);
});

const input = {
  title: "안녕, 오늘!", body: "\n# 새 글\n\n**내용**\n", description: "글 설명", category: "메모",
  tags: ["일상", "블로그"], image: "https://example.com/picture.webp",
  published: "2026-12-15", pinned: false, draft: true,
};

test("웹에서 한글 주소를 만들고 수정해도 글의 원래 주소와 ID를 유지한다", () => {
  const post = draftPost([], input);
  assert.match(draftPost([], { ...input, title: "🌱" }).url, /^\/posts\/post-[a-f0-9]{12}\/$/);
  assert.equal(post.url, "/posts/안녕-오늘/");
  assert.equal(post.sourcePath, "안녕-오늘.md");
  assert.equal(post.id, post._id);
  assert.equal(post.hidden, false);
  assert.equal(post.image, input.image);
  assert.equal(post.source.endsWith("---\n" + input.body), true);
  const edit = draftPost([post], { ...input, id: post.id, title: "바꾼 제목", slug: "other", draft: false });
  assert.equal(edit.url, post.url);
  assert.equal(edit.id, post.id);
  assert.equal(edit.title, "바꾼 제목");
  assert.equal(edit.draft, false);
  const pinned = draftPost([edit], { ...input, pinned: true, slug: "New-2", image: "/images/cat.webp" });
  assert.equal(pinned.url, "/posts/new-2/");
  const entries = [edit, pinned];
  assert.deepEqual(sortPosts(entries), [pinned, edit]);
  assert.deepEqual(entries, [edit, pinned]);
  assert.throws(() => draftPost(entries, input), { statusCode: 409 });
  assert.throws(() => draftPost([{ ...edit, deletedAt: "2026-12-15" }], { ...input, id: edit.id }), { statusCode: 404 });
});

test("웹 편집은 원본 파일, 숨김 설정, 이전 머리말을 보존하며 재이관해도 유지된다", async (t) => {
  const { db, root, add } = await fixture(t);
  const file = await add("old.md", original.replace("title:", "lang: ko\nalias: hello\ntitle:"));
  const [old] = await importPosts(root, db);
  const edit = draftPost([old], { ...input, id: old.id, image: "", hidden: false });
  assert.equal(edit.sourcePath, "old.md");
  assert.equal(edit.url, "/posts/hello/");
  assert.equal(edit.hidden, true);
  assert.match(edit.source, /^lang: ko$/m);
  await db.collection("posts").replaceOne({ _id: edit.id }, edit);
  assert.deepEqual(await importPosts(root, db), [edit]);
  assert.equal(await readFile(file, "utf8"), old.source);
});

test("웹 글쓰기에서 잘못된 경로, 날짜, 필드 형식과 빈 글을 거절한다", () => {
  for (const patch of [
    { title: "  " }, { body: "" }, { slug: "../no" }, { slug: "a/b" }, { image: "/images/../file" },
    { image: "http://example.com/photo" }, { image: "data:image/jpeg;base64,a" }, { published: "2026-02-29" },
    { image: "https://" }, { tags: [null] }, { tags: "태그" }, { draft: "false" }, { pinned: 1 },
  ]) {
    assert.throws(() => draftPost([], { ...input, ...patch }), { statusCode: 400 });
  }
});
