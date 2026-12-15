import { createHash, randomBytes } from "node:crypto";
import { link, lstat, mkdir, readFile, readdir, rmdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";

const POSTS = ["shirones", "content", "posts"];
const TRASH = [".blog-trash"];
const missing = () => failure(404, "해당 글을 찾을 수 없습니다. 목록을 새로고침해 주세요.");

function failure(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

// Check each segment before descending. In particular, do not follow a junction
// substituted for an old post folder between deletion and restoration.
async function directory(root, parts, create = false) {
  let path = root;
  for (const part of parts) {
    path = join(path, part);
    try {
      if ((await lstat(path)).isDirectory()) continue;
      if (!create) return null;
      throw failure(409, "대상 폴더에 다른 파일이나 링크가 있습니다.");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      if (!create) return null;
      await mkdir(path);
    }
  }
  return path;
}

async function* files(path, parents = []) {
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || entry.name.startsWith(".")) continue;
    const parts = [...parents, entry.name];
    if (entry.isDirectory()) yield* files(join(path, entry.name), parts);
    else if (entry.isFile() && /\.mdx?$/i.test(entry.name)) yield parts;
  }
}

function metadata(bytes, filename) {
  const header = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?$/m.exec(bytes.toString("utf8"));
  let data;
  try {
    if (header && header.index === 0) data = parse(header[1], { logLevel: "error" });
  } catch {
    // A post being edited should not hide all other posts or prevent recovery.
  }
  return {
    title: String(data?.title || filename.replace(/\.mdx?$/i, "")),
    published: String(data?.published ?? "").slice(0, 10),
    category: String(data?.category ?? ""),
    draft: data?.draft === true,
    pinned: data?.pinned === true,
  };
}

// Only discovered files can be selected. Never interpret a client ID as a path.
async function* records(root, archived) {
  const base = archived ? TRASH : POSTS;
  try {
    const path = await directory(root, base);
    if (!path) return;
    for await (const parts of files(path)) {
      if (archived && (parts.length < 2 || !/^\d{13}-[a-f0-9]{12}$/.test(parts[0]))) continue;
      const source = [...base, ...parts];
      const bytes = await readFile(join(root, ...source));
      const id = createHash("sha256").update(source.join("/")).update("\0").update(bytes).digest("base64url");
      const post = { id, ...metadata(bytes, parts.at(-1)) };
      if (archived) post.deletedAt = new Date(Number(parts[0].slice(0, 13))).toISOString();
      yield { source, post };
    }
  } catch (error) {
    if (error.code === "ENOENT") throw missing();
    throw failure(409, "글 목록을 읽지 못했습니다. 폴더와 파일 사용 상태를 확인해 주세요.");
  }
}

export async function listPosts(root) {
  const posts = [];
  const trash = [];
  for await (const { post } of records(root, false)) posts.push(post);
  for await (const { post } of records(root, true)) trash.push(post);
  posts.sort((a, b) => b.pinned - a.pinned || b.published.localeCompare(a.published) || a.title.localeCompare(b.title, "ko"));
  trash.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  return { posts, trash };
}

async function move(root, from, to) {
  const src = join(root, ...from);
  const dst = join(root, ...to);
  try {
    if (!(await directory(root, from.slice(0, -1))) || !(await lstat(src)).isFile()) throw missing();
    await directory(root, to.slice(0, -1), true);
    // Unlike rename, link cannot replace an existing destination. Both folders
    // live on the same volume, so the post's bytes and file metadata stay intact.
    await link(src, dst);
    try {
      await unlink(src);
    } catch (error) {
      await unlink(dst);
      throw error;
    }
  } catch (error) {
    if (error.statusCode) throw error;
    if (error.code === "ENOENT") throw missing();
    if (error.code === "EEXIST") throw failure(409, "같은 위치에 이미 글이 있어 덮어쓸 수 없습니다.");
    throw failure(409, "글을 이동하지 못했습니다. 폴더와 파일 사용 상태를 확인해 주세요.");
  }
  // Remove only empty archive folders, never a post's associated assets.
  if (from[0] === TRASH[0]) {
    for (let i = from.length - 1; i > 1; i--) {
      try {
        await rmdir(join(root, ...from.slice(0, i)));
      } catch {
        break;
      }
    }
  }
}

export async function changePost(root, action, id) {
  if (!["delete", "restore"].includes(action) || typeof id !== "string" || !/^[\w-]{43}$/.test(id)) {
    throw failure(400, "올바른 글과 작업을 선택해 주세요.");
  }
  const archived = action === "restore";
  for await (const { source, post } of records(root, archived)) {
    if (post.id !== id) continue;
    const target = archived
      ? [...POSTS, ...source.slice(TRASH.length + 1)]
      : [...TRASH, `${Date.now()}-${randomBytes(6).toString("hex")}`, ...source.slice(POSTS.length)];
    await move(root, source, target);
    return async () => move(root, target, source);
  }
  throw missing();
}
