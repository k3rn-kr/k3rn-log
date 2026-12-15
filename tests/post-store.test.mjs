import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, rmdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { changePost, listPosts } from "../scripts/post-store.mjs";

const entry = Buffer.from("\uFEFF---\r\ntitle: '글: 하나'\r\npublished: 2026-12-15\r\ncategory: 노트\r\npinned: true\r\ndraft: true\r\n---\r\n한글\r\n");

async function sample(t) {
  const root = await mkdtemp(join(tmpdir(), "k3rn-posts-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const posts = join(root, "shirones/content/posts");
  async function add(path, data = entry) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
    return path;
  }
  return { root, posts, add };
}

test("하위 글과 메타데이터를 읽고 글만 보관한 뒤 원본 그대로 복원한다", async (t) => {
  const { root, posts, add } = await sample(t);
  assert.deepEqual(await listPosts(root), { posts: [], trash: [] });
  const article = await add(join(posts, "내 글/index.mdx"));
  const image = await add(join(posts, "내 글/photo.webp"), "picture");
  const series = await add(join(root, "shirones/content/series/series.md"));
  await add(join(posts, "index.md"), "---\ntitle: 일반 글\npublished: 2026-12-16\n---\n");
  const before = await listPosts(root);
  assert.equal(before.posts.length, 2);
  const [first, second] = before.posts;
  assert.match(first.id, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(first, {
    id: first.id, title: "글: 하나", published: "2026-12-15", category: "노트", pinned: true, draft: true,
  });
  assert.equal(second.draft, false);
  await changePost(root, "delete", first.id);
  await assert.rejects(readFile(article), { code: "ENOENT" });
  assert.equal(await readFile(image, "utf8"), "picture");
  assert.deepEqual(await readFile(series), entry);
  const { trash, posts: active } = await listPosts(root);
  assert.deepEqual(active, [second]);
  assert.equal(trash.length, 1);
  assert.notEqual(trash[0].id, first.id);
  assert.ok(Number.isFinite(Date.parse(trash[0].deletedAt)));
  const archive = join(root, ".blog-trash");
  const [batch] = await readdir(archive);
  assert.deepEqual(await readFile(join(archive, batch, "내 글/index.mdx")), entry);
  await changePost(root, "restore", trash[0].id);
  assert.deepEqual(await readFile(article), entry);
  assert.deepEqual(await listPosts(root), before);
  assert.deepEqual(await readdir(archive), []);
});

test("삭제와 복원 모두 빌드 실패 시 되돌릴 수 있다", async (t) => {
  const { root, posts, add } = await sample(t);
  await add(join(posts, "dir/old.md"));
  const initial = await listPosts(root);
  const undoDelete = await changePost(root, "delete", initial.posts[0].id);
  const archived = await listPosts(root);
  const undoRestore = await changePost(root, "restore", archived.trash[0].id);
  assert.deepEqual(await listPosts(root), initial);
  await undoRestore();
  assert.deepEqual(await listPosts(root), archived);
  await undoDelete();
  assert.deepEqual(await listPosts(root), initial);
});

test("같은 이름의 새 파일을 보존하고 휴지통에서 두 버전을 구분한다", async (t) => {
  const { root, posts, add } = await sample(t);
  const file = await add(join(posts, "post.md"));
  const original = (await listPosts(root)).posts[0];
  const undo = await changePost(root, "delete", original.id);
  const archived = (await listPosts(root)).trash[0];
  await add(file, "new");
  await assert.rejects(changePost(root, "restore", archived.id), { statusCode: 409 });
  await assert.rejects(undo(), { statusCode: 409 });
  assert.equal(await readFile(file, "utf8"), "new");
  await assert.rejects(changePost(root, "delete", original.id), { statusCode: 404 });
  await changePost(root, "delete", (await listPosts(root)).posts[0].id);
  const { trash } = await listPosts(root);
  assert.equal(trash.length, 2);
  assert.notEqual(trash[0].id, trash[1].id);
  await changePost(root, "restore", archived.id);
  assert.deepEqual(await readFile(file), entry);
});

test("잘못된 작업, 경로 문자열, 만료된 ID를 거부한다", async (t) => {
  const { root, posts, add } = await sample(t);
  const file = await add(join(posts, "post.md"));
  const { id } = (await listPosts(root)).posts[0];
  await assert.rejects(changePost(root, "remove", id), { statusCode: 400 });
  await assert.rejects(changePost(root, "delete", "../post.md"), { statusCode: 400 });
  await assert.rejects(changePost(root, "restore", id), { statusCode: 404 });
  await assert.rejects(changePost(root, "delete", "a".repeat(43)), { statusCode: 404 });
  assert.deepEqual(await readFile(file), entry);
});

test("연결된 폴더를 목록과 복원 대상에서 제외한다", async (t) => {
  const { root, posts, add } = await sample(t);
  const other = join(root, "other");
  await add(join(other, "outside.md"));
  const folder = join(posts, "nested");
  await add(join(folder, "inside.md"));
  await changePost(root, "delete", (await listPosts(root)).posts[0].id);
  await rmdir(folder);
  await symlink(other, folder, "junction");
  const { posts: active, trash } = await listPosts(root);
  assert.deepEqual(active, []);
  await assert.rejects(changePost(root, "restore", trash[0].id), { statusCode: 409 });
  assert.deepEqual(await readdir(other), ["outside.md"]);
});

test("휴지통이 공개 폴더로 연결되어 있으면 원본을 이동하지 않는다", async (t) => {
  const { root, posts, add } = await sample(t);
  const publicDir = join(root, "public");
  await mkdir(publicDir);
  await symlink(publicDir, join(root, ".blog-trash"), "junction");
  const file = await add(join(posts, "sample.md"));
  const { id } = (await listPosts(root)).posts[0];
  await assert.rejects(changePost(root, "delete", id), { statusCode: 409 });
  assert.deepEqual(await readFile(file), entry);
  assert.deepEqual(await readdir(publicDir), []);
});
