import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { importCommunity } from "../scripts/import-community.mjs";
import { testDb } from "./test-db.mjs";

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "k3rn-import-"));
  const file = join(dir, "source.sqlite");
  const sql = new DatabaseSync(file);
  t.after(async () => {
    sql.close();
    await rm(dir, { recursive: true, force: true });
  });
  // Keep the writer open so the inserts are visible only via the WAL.
  sql.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA wal_autocheckpoint = 0;
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, role TEXT, salt BLOB, password_hash BLOB);
    CREATE TABLE sessions (token_hash BLOB PRIMARY KEY, user_id INTEGER, expires_at INTEGER);
    CREATE TABLE comments (id INTEGER PRIMARY KEY AUTOINCREMENT, post TEXT, author_id INTEGER, text TEXT, created_at TEXT);
    INSERT INTO users VALUES (1, 'k3rn', 'admin', NULL, NULL);
  `);
  const salt = randomBytes(16);
  const hash = randomBytes(32);
  const tokenHash = randomBytes(32);
  const expiry = Date.now() + 86_400_000;
  const createdAt = "2026-12-15T02:31:20.945Z";
  sql.prepare("INSERT INTO users VALUES (8, 'User한글', 'member', ?, ?)").run(salt, hash);
  sql.prepare("INSERT INTO sessions VALUES (?, 8, ?)").run(tokenHash, expiry);
  const add = sql.prepare("INSERT INTO comments VALUES (?, 'welcome', 8, ?, ?)");
  add.run(2, "댓글\n두 번째 줄", createdAt);
  add.run(10, "지운 댓글", createdAt);
  sql.exec("DELETE FROM comments WHERE id = 10");
  return { file, salt, hash, tokenHash, expiry, createdAt };
}

test("WAL의 원본과 삭제 후 번호를 보존하고 모든 필드를 검증해 다시 실행한다", async (t) => {
  const db = await testDb(t);
  const { file, salt, hash, tokenHash, expiry, createdAt } = await fixture(t);
  const original = await readFile(file);
  const wal = await readFile(file + "-wal");
  await db.collection("counters").insertOne({ _id: "other", seq: 50 });
  const counts = { users: 2, sessions: 1, comments: 1 };
  assert.deepEqual(await importCommunity(file, db), counts);
  assert.deepEqual(await importCommunity(file, db), counts);
  assert.deepEqual(await db.collection("users").findOne({ _id: 1 }), {
    _id: 1, username: "k3rn", key: "k3rn", role: "admin", salt: null, passwordHash: null,
  });
  const user = await db.collection("users").findOne({ _id: 8 }, { promoteBuffers: true });
  assert.equal(user.key, "user한글");
  assert.equal(user.username, "User한글");
  assert.equal(user.role, "member");
  assert.ok(salt.equals(user.salt) && hash.equals(user.passwordHash));
  const session = await db.collection("sessions").findOne({});
  assert.ok(session._id === tokenHash.toString("hex"));
  assert.equal(session.userId, 8);
  assert.equal(session.expiresAt.getTime(), expiry);
  assert.deepEqual(await db.collection("comments").findOne({}), {
    _id: 2, post: "welcome", authorId: 8, text: "댓글\n두 번째 줄", createdAt,
  });
  assert.deepEqual(await db.collection("counters").find().sort({ _id: 1 }).toArray(), [
    { _id: "comments", seq: 10 }, { _id: "other", seq: 50 }, { _id: "users", seq: 8 },
  ]);
  assert.ok(original.equals(await readFile(file)));
  assert.ok(wal.equals(await readFile(file + "-wal")));
});

test("기존 대상이 일부만 채워진 경우 나머지도 쓰지 않는다", async (t) => {
  const db = await testDb(t);
  const { file } = await fixture(t);
  const previous = { _id: 2, text: "기존 글" };
  await db.collection("comments").insertOne(previous);
  await assert.rejects(importCommunity(file, db), /일치하지/);
  assert.deepEqual(await db.collection("comments").find().toArray(), [previous]);
  for (const name of ["users", "sessions", "counters"]) {
    assert.equal(await db.collection(name).countDocuments(), 0);
  }
});

test("건수가 같아도 필드가 다르면 값을 덮어쓰지 않고 중단한다", async (t) => {
  const db = await testDb(t);
  const { file } = await fixture(t);
  await importCommunity(file, db);
  for (const [name, filter, field, value] of [
    ["users", { _id: 8 }, "passwordHash", randomBytes(32)],
    ["sessions", { userId: 8 }, "expiresAt", new Date(0)],
    ["comments", { _id: 2 }, "text", "기존 댓글"],
    ["counters", { _id: "comments" }, "seq", 22],
  ]) {
    const target = db.collection(name);
    const saved = await target.findOne(filter);
    await target.updateOne(filter, { $set: { [field]: value } });
    await assert.rejects(importCommunity(file, db), /일치하지/);
    assert.equal(await target.countDocuments({ ...filter, [field]: value }), 1);
    await target.updateOne(filter, { $set: { [field]: saved[field] } });
  }
});
