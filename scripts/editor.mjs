import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { loadPosts, setPostDeleted, draftPost, sortPosts } from "./posts.mjs";

const DEFAULT_AVATAR = "/images/cat.webp";
const MAX_BYTES = 4 * 1024 * 1024;
const error = (statusCode, message) => Object.assign(new Error(message), { statusCode });

function text(value, label, min, max) {
  if (typeof value !== "string" || value.trim().length < min || [...value].length > max) {
    throw error(400, `${label} 항목은 ${min}~${max}자로 입력해 주세요.`);
  }
  return value;
}

async function imageData(value) {
  const header = typeof value === "string" && /^data:image\/(png|jpeg|webp);base64,/.exec(value);
  if (!header) throw error(400, "PNG, JPEG, WebP 사진을 선택해 주세요.");
  const encoded = value.slice(header[0].length);
  if (encoded.length > 4 * Math.ceil(MAX_BYTES / 3) || Buffer.byteLength(encoded, "base64") > MAX_BYTES) {
    throw error(413, "사진은 4MB 이하로 선택해 주세요.");
  }
  if (!/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)) throw error(400, "사진 데이터를 읽을 수 없습니다.");
  try {
    const photo = sharp(Buffer.from(encoded, "base64"), { limitInputPixels: 24_000_000 });
    if ((await photo.metadata()).format !== header[1]) throw new Error();
    return await photo.rotate().resize(512, 512, { fit: "cover" }).webp({ quality: 85 }).toBuffer();
  } catch {
    throw error(400, "사진을 읽지 못했습니다. 2,400만 화소 이하의 PNG, JPEG, WebP 파일을 선택해 주세요.");
  }
}

function linksFor(input = []) {
  if (!Array.isArray(input) || input.length > 8) throw error(400, "프로필 링크는 8개까지 등록할 수 있어요.");
  return [...new Set(input.map(value => {
    const link = typeof value === "string" && value.length <= 2048 && URL.parse(value);
    if (!link || link.protocol !== "https:" || link.username || link.password) {
      throw error(400, "https로 시작하는 공개 프로필 주소를 입력하세요.");
    }
    return link.href;
  }))];
}

export async function importProfile(root, db) {
  const site = db.collection("site");
  if (await site.findOne({ _id: "author" }, { projection: { _id: 1 } })) return;
  const initial = JSON.parse(await readFile(join(root, "shirones/profile.json"), "utf8"));
  const about = await readFile(join(root, "shirones/content/spec/about.md"), "utf8");
  const profile = { name: initial.name, bio: initial.bio, avatar: initial.avatar, links: linksFor(initial.links) };
  const photo = /^\/images\/avatar-[a-f0-9]+\.webp$/.test(profile.avatar)
    ? await readFile(join(root, "public", profile.avatar)) : null;
  await site.insertOne({ _id: "author", profile, about, photo });
}

function summary({ profile, about, entries }) {
  const posts = [], trash = [];
  for (const { source, sourcePath, _id, ...entry } of entries) {
    (entry.deletedAt ? trash : posts).push(entry);
  }
  trash.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  return { profile, about, posts, trash };
}

// Assemble the new public view before committing the single MongoDB change.
// A failed validation or search-index refresh leaves the previous site intact.
export async function createEditor(db, prepare) {
  const site = db.collection("site");
  const author = await site.findOne({ _id: "author" }, { promoteBuffers: true });
  if (!author) throw new Error("블로그 데이터를 먼저 가져와 주세요.");
  let state = { ...author, entries: await loadPosts(db) };
  let view = await prepare(state);
  let busy = false;

  async function change(action, body) {
    if (busy) throw error(409, "저장 중입니다. 잠시 후 다시 시도해 주세요.");
    busy = true;
    try {
      const next = { ...state };
      let commit;
      if (action === "profile") {
        const profile = {
          name: text(body.name, "이름", 1, 30).trim(),
          bio: text(body.bio, "한 줄 소개", 0, 160),
          avatar: state.profile.avatar,
          links: linksFor(body.links === undefined ? state.profile.links : body.links),
        };
        if (body.avatar === null) {
          next.photo = null;
          profile.avatar = DEFAULT_AVATAR;
        } else if (body.avatar !== undefined) {
          next.photo = await imageData(body.avatar);
          const digest = createHash("sha256").update(next.photo).digest("hex").slice(0, 24);
          profile.avatar = "/images/avatar-" + digest + ".webp";
        }
        next.profile = profile;
        commit = () => site.updateOne({ _id: "author" }, { $set: { profile, photo: next.photo } });
      } else if (action === "about") {
        next.about = text(body.about, "소개", 1, 20000);
        commit = () => site.updateOne({ _id: "author" }, { $set: { about: next.about } });
      } else if (action === "post") {
        const post = draftPost(state.entries, body);
        next.entries = [...state.entries.filter(row => row.id !== post.id), post];
        const posts = db.collection("posts");
        commit = async () => {
          try {
            if (body.id) return await posts.replaceOne({ _id: post.id, deletedAt: null }, post);
            return await posts.insertOne(post);
          } catch (err) {
            if (err.code === 11000) throw error(409, "이미 사용 중인 글 주소예요.");
            throw err;
          }
        };
      } else if (action === "delete" || action === "restore") {
        const remove = action === "delete";
        const entry = state.entries.find(item => item.id === body.id && Boolean(item.deletedAt) !== remove);
        if (!entry) throw error(404, "글을 찾지 못했습니다. 목록을 새로고침해 주세요.");
        if (!remove && state.entries.some(item => item.url === entry.url && !item.deletedAt)) {
          throw error(409, "같은 주소에 이미 다른 글이 있어요.");
        }
        next.entries = state.entries.map(item => item === entry
          ? { ...entry, deletedAt: remove ? new Date().toISOString() : null } : item);
        commit = () => setPostDeleted(db, entry.id, remove);
      } else throw error(400, "지원하지 않는 작업입니다.");

      if (next.entries !== state.entries) next.entries = sortPosts(next.entries);
      const prepared = await prepare(next);
      const result = await commit();
      if (result?.matchedCount === 0) throw error(409, "다른 변경이 있어요. 다시 불러와 주세요.");
      state = next;
      view = prepared;
      return summary(state);
    } finally { busy = false; }
  }

  return { read: () => summary(state), current: () => view, change };
}
