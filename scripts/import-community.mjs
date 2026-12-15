import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";

function snapshot(file) {
  const source = new DatabaseSync(file, { readOnly: true, timeout: 5000 });
  try {
    // Read the live WAL and all three tables at the same SQLite snapshot.
    source.exec("BEGIN");
    const users = source.prepare("SELECT id, username, role, salt, password_hash FROM users").all()
      .map(({ id, username, role, salt, password_hash }) => ({
        _id: id, username, key: username.toLowerCase(), role,
        salt: salt === null ? null : Buffer.from(salt),
        passwordHash: password_hash === null ? null : Buffer.from(password_hash),
      }));
    const sessions = source.prepare("SELECT token_hash, user_id, expires_at FROM sessions").all()
      .map(({ token_hash, user_id, expires_at }) => ({
        _id: Buffer.from(token_hash).toString("hex"), userId: user_id, expiresAt: new Date(expires_at),
      }));
    const comments = source.prepare("SELECT id, post, author_id, text, created_at FROM comments").all()
      .map(({ id, post, author_id, text, created_at }) => ({
        _id: id, post, authorId: author_id, text, createdAt: created_at,
      }));
    // AUTOINCREMENT can exceed the largest surviving comment after a deletion.
    const hasSequence = source.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'sqlite_sequence'").get();
    const last = hasSequence && source.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'comments'").get();
    const highest = (rows, start = 0) => rows.reduce((seq, row) => Math.max(seq, row._id), start);
    const counters = [
      { _id: "users", seq: highest(users) },
      { _id: "comments", seq: highest(comments, last?.seq ?? 0) },
    ];
    return { users, sessions, comments, counters };
  } finally {
    source.close();
  }
}

export async function importCommunity(sqliteFile, db) {
  const source = snapshot(sqliteFile);
  const groups = Object.entries(source).map(([name, rows]) => ({
    collection: db.collection(name), rows,
    filter: name === "counters" ? { _id: { $in: ["users", "comments"] } } : {},
  }));

  let equal;
  try {
    // Existing installations are verified only. Never merge or replace accounts.
    const existing = await Promise.all(groups.map(({ collection, filter }) =>
      collection.findOne(filter, { projection: { _id: 1 } })));
    if (!existing.some(Boolean)) {
      for (const { collection, rows } of groups) {
        if (rows.length) await collection.insertMany(rows);
      }
    }

    equal = true;
    for (const { collection, rows, filter } of groups) {
      const expected = new Map(rows.map((row) => [row._id, row]));
      for await (const record of collection.find(filter, { promoteBuffers: true })) {
        if (!isDeepStrictEqual(expected.get(record._id), record)) equal = false;
        expected.delete(record._id);
      }
      if (expected.size) equal = false;
    }
  } catch {
    // Driver errors may contain duplicate key values or entire documents.
    throw new Error("MongoDB 커뮤니티 이전 중 오류가 발생했습니다. 연결과 대상 컬렉션을 확인해 주세요.");
  }
  if (!equal) throw new Error("원본과 MongoDB의 커뮤니티 데이터가 일치하지 않아 이전을 중단했습니다.");
  return { users: source.users.length, sessions: source.sessions.length, comments: source.comments.length };
}
