import { createHash, randomBytes } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { slug } from "github-slugger";
import { parse, stringify } from "yaml";

const sources = ["shirones/content/posts", ".blog-trash"];
const extension = /\.mdx?$/i;
const failure = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const conflict = () => failure(409, "같은 주소의 글이 이미 있어 덮어쓸 수 없습니다.");

async function* files(directory, parts = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    const path = [...parts, entry.name];
    if (entry.isDirectory()) yield* files(join(directory, entry.name), path);
    else if (entry.isFile() && extension.test(entry.name)) yield path;
  }
}

function markdown(source, path) {
  if (!/^\uFEFF?---[ \t]*\r?\n/.test(source)) return { data: {}, body: source };
  const header = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(source);
  try {
    if (!header) throw new Error();
    const data = parse(header[1], { logLevel: "error" }) ?? {};
    if (typeof data !== "object" || Array.isArray(data)) throw new Error();
    return { data, body: source.slice(header[0].length) };
  } catch {
    throw failure(400, "글의 YAML 머리말을 확인해 주세요. " + path);
  }
}

function postUrl(path, data) {
  // Match Astro's default URL segments, including its nested index.md handling.
  const custom = String(data.alias || data.slug || "").trim();
  const route = custom || path.replace(extension, "").split("/").map((part) => slug(part)).join("/").replace(/\/index$/, "");
  const key = route.normalize("NFC").replace(/^\/+|\/+$/g, "").replace(/^posts\//, "");
  if (key.split("/").some((part) => !part || part === "." || part === ".." || /[?#%\\\p{Cc}]/u.test(part))) {
    throw failure(400, "글 주소를 확인해 주세요. " + path);
  }
  return "/posts/" + key + "/";
}

function postImage(image) {
  if (typeof image !== "string" || !image.startsWith("/images/") || /[?#%\\\p{Cc}]/u.test(image)) return "";
  return image.split("/").slice(2).some((part) => !part || part === "." || part === "..") ? "" : image;
}

function isDate(value) {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

function field(value, label, max, required = false) {
  if (typeof value !== "string" || !value.isWellFormed() || value.includes("\0")
      || (required && !value.trim()) || [...value].length > max) {
    throw failure(400, label + " 항목은 " + (required ? 1 : 0) + "~" + max + "자로 입력해 주세요.");
  }
  return value;
}

function newSlug(value, title) {
  const custom = field(value ?? "", "글 주소", 100).trim().normalize("NFC").toLowerCase();
  const generated = slug(title.normalize("NFC")).replace(/[^\p{L}\p{N}_-]/gu, "").replace(/-+/g, "-");
  const key = custom || [...generated].slice(0, 100).join("").replace(/^-+|-+$/g, "");
  // A title consisting solely of emoji or punctuation has no slug characters.
  if (!key) return "post-" + createHash("sha256").update(title).digest("hex").slice(0, 12);
  if (!/^[\p{L}\p{N}_-]+$/u.test(key)) {
    throw failure(400, "주소에 사용할 짧은 글 이름을 한글, 영문, 숫자, 밑줄, 하이픈으로 입력해 주세요.");
  }
  return key;
}

export function draftPost(entries, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw failure(400, "글 내용을 확인해 주세요.");
  let current;
  if (input.id !== undefined && input.id !== "") {
    if (typeof input.id !== "string" || !/^[\w-]{43}$/.test(input.id)) throw failure(400, "올바른 글을 선택해 주세요.");
    current = entries.find((entry) => entry.id === input.id && !entry.deletedAt);
    if (!current) throw failure(404, "해당 글을 찾을 수 없습니다.");
  }
  const title = field(input.title, "제목", 150, true).trim();
  const body = field(input.body, "본문", 100000, true);
  const description = field(input.description, "설명", 500).trim();
  const category = field(input.category, "카테고리", 50).trim();
  const image = field(input.image, "이미지 주소", 2048).trim();
  if (image && !postImage(image)) {
    const target = URL.parse(image);
    if (!/^https:\/\//i.test(image) || !target || target.username || target.password || /[\\\p{Cc}]/u.test(image)) {
      throw failure(400, "이미지는 /images/ 경로나 HTTPS 주소를 사용해 주세요.");
    }
  }
  if (!Array.isArray(input.tags) || input.tags.length > 20) throw failure(400, "태그는 20개까지 입력해 주세요.");
  const tags = [...new Set(input.tags.map((tag) => field(tag, "태그", 40, true).trim()))];
  const { published, pinned, draft } = input;
  if (!isDate(published)) throw failure(400, "글의 발행일을 확인해 주세요.");
  if (typeof pinned !== "boolean" || typeof draft !== "boolean") throw failure(400, "글의 공개 설정을 확인해 주세요.");

  const id = current?.id ?? randomBytes(32).toString("base64url");
  const sourcePath = current?.sourcePath ?? newSlug(input.slug, title) + ".md";
  const url = current?.url ?? postUrl(sourcePath, {});
  if (entries.some((entry) => !entry.deletedAt && entry.id !== id && entry.url === url)) throw conflict();
  const data = { title, description, published, category, tags, pinned, image, draft, hidden: current?.hidden ?? false };
  const original = current ? markdown(current.source, sourcePath).data : {};
  const source = "---\n" + stringify({ ...original, ...data }) + "---\n" + body;
  return { _id: id, id, sourcePath, source, url, ...data, body, deletedAt: null, webEdited: true };
}

async function* readPosts(root, base) {
  let directory = root;
  for (const part of base.split("/")) {
    directory = join(directory, part);
    try {
      if (!(await lstat(directory)).isDirectory()) return;
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw error;
    }
  }
  const archived = base === ".blog-trash";
  for await (const parts of files(directory)) {
    if (archived && (parts.length < 2 || !/^\d{13}-[a-f0-9]{12}$/.test(parts[0]))) continue;
    const sourcePath = parts.slice(archived ? 1 : 0).join("/");
    const file = join(directory, ...parts);
    const source = await readFile(file, "utf8");
    const { data, body } = markdown(source, sourcePath);
    // Include the archive batch in the identity, but never the file contents.
    // This keeps edits stable and distinguishes older versions of one filename.
    const id = createHash("sha256").update([base, ...parts].join("/")).digest("base64url");
    const published = String(data.published || (await lstat(file)).mtime.toISOString()).slice(0, 10);
    if (!isDate(published)) {
      throw failure(400, "글의 발행일을 확인해 주세요. " + sourcePath);
    }
    const tags = Array.isArray(data.tags) ? data.tags : [data.tags ?? ""];
    yield {
      _id: id, id, sourcePath, source, url: postUrl(sourcePath, data),
      title: String(data.title || parts.at(-1).replace(extension, "")),
      description: String(data.description ?? ""), published, category: String(data.category ?? ""),
      tags: tags.map((tag) => String(tag).trim()).filter(Boolean),
      pinned: data.pinned === true, image: postImage(data.image),
      draft: data.draft === true, hidden: data.hidden === true, body,
      deletedAt: archived ? new Date(Number(parts[0].slice(0, 13))).toISOString() : null,
    };
  }
}

export async function importPosts(root, db) {
  const posts = db.collection("posts");
  const entries = [];
  for (const base of sources) {
    for await (const post of readPosts(root, base)) entries.push(post);
  }

  try {
    // Only live URLs must be unique. This also arbitrates concurrent restores.
    await posts.createIndex({ url: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
    if (!entries.length) return loadPosts(db);
    const existing = await posts.find({}, { projection: { url: 1, deletedAt: 1, webEdited: 1 } }).toArray();
    const states = new Map(existing.map((row) => [row._id, row]));
    const occupied = new Map(existing.filter((row) => !row.deletedAt).map((row) => [row.url, row._id]));
    const updates = [];
    for (const { _id, deletedAt, ...fields } of entries) {
      const state = states.get(_id);
      if (state?.webEdited) continue;
      const deleted = state ? state.deletedAt : deletedAt;
      if (!deleted) {
        if (occupied.has(fields.url) && occupied.get(fields.url) !== _id) throw conflict();
        occupied.set(fields.url, _id);
      }
      updates.push({ updateOne: {
        filter: { _id, webEdited: { $ne: true } },
        update: { $set: fields, $setOnInsert: { deletedAt } },
        upsert: !state,
      } });
    }
    if (updates.length) await posts.bulkWrite(updates);
  } catch (error) {
    if (error.code === 11000) throw conflict();
    throw error;
  }
  return loadPosts(db);
}

export async function loadPosts(db) {
  return sortPosts(await db.collection("posts").find().toArray());
}

export function sortPosts(entries) {
  return entries.toSorted((a, b) =>
    Number(!!a.deletedAt) - Number(!!b.deletedAt)
    || (b.deletedAt ?? "").localeCompare(a.deletedAt ?? "")
    || b.pinned - a.pinned || b.published.localeCompare(a.published)
    || a.title.localeCompare(b.title, "ko") || a.id.localeCompare(b.id));
}

export async function setPostDeleted(db, id, deleted) {
  if (typeof id !== "string" || !/^[\w-]{43}$/.test(id) || typeof deleted !== "boolean") {
    throw failure(400, "올바른 글과 작업을 선택해 주세요.");
  }
  const posts = db.collection("posts");
  try {
    const post = await posts.findOneAndUpdate(
      { _id: id, deletedAt: deleted ? null : { $ne: null } },
      { $set: { deletedAt: deleted ? new Date().toISOString() : null } },
      { returnDocument: "after", includeResultMetadata: false },
    );
    if (post) return post;
  } catch (error) {
    if (error.code === 11000) throw conflict();
    throw error;
  }
  if (await posts.findOne({ _id: id }, { projection: { _id: 1 } })) {
    throw failure(409, "이미 글 상태가 변경되었습니다. 목록을 새로고침해 주세요.");
  }
  throw failure(404, "해당 글을 찾을 수 없습니다.");
}
