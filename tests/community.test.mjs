import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { createCommunity } from "../scripts/community.mjs";
import { testDb } from "./test-db.mjs";

const article = "/posts/hello/";
const other = "/posts/second/";
const password = "임시 가입 비밀번호 12";

async function fixture(t) {
  const db = await testDb(t);
  return { db, api: await createCommunity(db) };
}

test("예약된 관리자 계정은 다른 인스턴스와 동시에 설정해도 한 번만 활성화된다", async (t) => {
  const { api, db } = await fixture(t);
  const second = await createCommunity(db);
  assert.equal(await api.needsSetup(), true);
  await assert.rejects(api.register("K3RN", password), { statusCode: 409 });
  await assert.rejects(api.login("k3rn", password), { statusCode: 401 });
  await assert.rejects(api.setup("a".repeat(11)), { statusCode: 400 });
  const passwords = ["b".repeat(12), "c".repeat(12)];
  const results = await Promise.allSettled([api.setup(passwords[0]), second.setup(passwords[1])]);
  const winner = results.findIndex((entry) => entry.status === "fulfilled");
  assert.notEqual(winner, -1);
  assert.equal(results[1 - winner].reason.statusCode, 409);
  const { user, token } = results[winner].value;
  assert.deepEqual(user, { id: 1, username: "k3rn", role: "admin" });
  assert.deepEqual(await second.getUser(token), user);
  const reopened = await createCommunity(db);
  assert.equal(await reopened.needsSetup(), false);
  assert.deepEqual((await api.login("K3rn", passwords[winner])).user, user);
  await assert.rejects(api.login("k3rn", passwords[1 - winner]), { statusCode: 401 });
  await assert.rejects(api.setup(password), { statusCode: 409 });
});

test("회원 가입은 아이디와 비밀번호의 경계를 검사하고 중복 가입과 임의 권한을 막는다", async (t) => {
  const { api, db } = await fixture(t);
  for (const name of ["가", "a".repeat(21), "두 단어", "abc-", "123!", null, 42]) {
    await assert.rejects(api.register(name, password), { statusCode: 400 });
  }
  for (const value of ["a".repeat(9), "나".repeat(129), null, " ".repeat(15), {}]) {
    await assert.rejects(api.register("테스트", value), { statusCode: 400 });
  }
  const second = await createCommunity(db);
  const results = await Promise.allSettled([
    api.register("한글_User1", password, "admin"),
    second.register("한글_user1".normalize("NFD"), password, "admin"),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.find((result) => result.status === "rejected").reason.statusCode, 409);
  const { user } = results.find((result) => result.status === "fulfilled").value;
  assert.equal(user.role, "member");
  assert.equal(typeof user.id, "number");
  assert.deepEqual((await api.login("한글_USER1", password)).user, user);
  await assert.rejects(api.login("한글_user1", "비밀번호 오류"), { statusCode: 401 });
  await assert.rejects(api.login("미등록", password), { statusCode: 401 });
  await api.register("a_".repeat(10), "x".repeat(10));
  await api.register("두자", "가".repeat(128));
});

test("같은 비밀번호라도 솔트와 해시가 다르고 세션은 원문 없이 저장되고 개별 만료된다", async (t) => {
  const { api, db } = await fixture(t);
  const { user, token } = await api.register("봄날", password);
  const another = await api.register("한겨울", password);
  const login = await api.login("봄날", password);
  assert.notEqual(login.token, token);
  assert.match(token, /^[a-zA-Z0-9_-]{43}$/);
  const second = await createCommunity(db);
  assert.deepEqual(await second.getUser(token), user);
  for (const invalid of [null, undefined, "", "x".repeat(43), {}, 12]) {
    assert.equal(await api.getUser(invalid), null);
    await api.logout(invalid);
  }
  const [a, b] = await db.collection("users").find({ role: "member" }, { promoteBuffers: true }).toArray();
  assert.notDeepEqual(a.salt, b.salt);
  assert.notDeepEqual(a.passwordHash, b.passwordHash);
  assert.equal(a.passwordHash.byteLength, 32);
  const hash = createHash("sha256").update(token).digest("hex");
  const sessions = db.collection("sessions");
  const session = await sessions.findOne({ _id: hash });
  assert.equal(session.userId, user.id);
  assert.deepEqual(Object.keys(session).sort(), ["_id", "expiresAt", "userId"]);
  assert.ok(session.expiresAt instanceof Date);
  assert.ok(session.expiresAt > Date.now());
  assert.ok(session.expiresAt <= Date.now() + 7 * 86400000);
  const indexes = await sessions.indexes();
  assert.ok(indexes.some((index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0));
  await sessions.updateOne({ _id: hash }, { $set: { expiresAt: new Date(0) } });
  assert.equal(await api.getUser(token), null);
  assert.deepEqual(await api.getUser(login.token), user);
  await api.logout(login.token);
  assert.equal(await api.getUser(login.token), null);
  assert.deepEqual(await api.getUser(another.token), another.user);
});

test("댓글은 글별로 분리되고 작성자와 관리자만 삭제할 수 있다", async (t) => {
  const { api } = await fixture(t);
  const { user: author } = await api.register("작가", password);
  const { user: reader } = await api.register("독자", password);
  const { user: admin } = await api.setup(password);
  await assert.rejects(api.addComment(article, null, "익명"), { statusCode: 401 });
  for (const text of ["  \n ", 10, null, "가".repeat(1501), "문자\u0000열"]) {
    await assert.rejects(api.addComment(article, author, text), { statusCode: 400 });
  }
  const firstId = await api.addComment(article, author, "  <b>테스트</b>\r\n다음 줄  ");
  await api.addComment(article, admin, "반가워요");
  const [first, second] = await api.listComments(article, null);
  assert.deepEqual(first, {
    id: firstId, username: author.username, role: "member", text: "<b>테스트</b>\n다음 줄",
    createdAt: new Date(first.createdAt).toISOString(), canDelete: false,
  });
  assert.equal(second.role, "admin");
  assert.equal(second.canDelete, false);
  assert.deepEqual(await api.listComments(other, admin), []);
  assert.deepEqual((await api.listComments(article, author)).map((c) => c.canDelete), [true, false]);
  assert.deepEqual((await api.listComments(article, admin)).map((c) => c.canDelete), [true, true]);
  await assert.rejects(api.removeComment(article, null, first.id), { statusCode: 401 });
  await assert.rejects(api.removeComment(article, author, 0), { statusCode: 400 });
  await assert.rejects(api.removeComment(article, { ...reader, role: "admin" }, first.id), { statusCode: 403 });
  await assert.rejects(api.removeComment(other, admin, first.id), { statusCode: 404 });
  await api.removeComment(article, author, first.id);
  await assert.rejects(api.removeComment(article, admin, first.id), { statusCode: 404 });
  await api.addComment(article, author, "한 번 더");
  const latest = (await api.listComments(article, admin)).at(-1);
  await api.removeComment(article, admin, latest.id);
  assert.deepEqual(await api.listComments(article, null), [second]);
});

test("댓글은 최근 100개만 오래된 순으로 표시하고 유니코드 글자 수를 기준으로 제한한다", async (t) => {
  const { api } = await fixture(t);
  const { user } = await api.register("기록", password);
  for (let i = 1; i <= 102; i++) await api.addComment(article, user, String(i));
  await api.addComment(other, user, "🌱".repeat(1500));
  const comments = await api.listComments(article, user);
  assert.deepEqual(comments.map((c) => c.text), Array.from({ length: 100 }, (_, i) => String(i + 3)));
  assert.equal((await api.listComments(other, null))[0].text, "🌱".repeat(1500));
});

test("동시에 작성한 댓글의 번호는 중복되지 않고 삭제는 한 번만 성공한다", async (t) => {
  const { api, db } = await fixture(t);
  const second = await createCommunity(db);
  const { user } = await api.register("동시작성", password);
  const ids = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    (i % 2 ? api : second).addComment(article, user, String(i))));
  assert.equal(new Set(ids).size, ids.length);
  const comments = await api.listComments(article, user);
  assert.deepEqual(comments.map((c) => c.id), ids.toSorted((a, b) => a - b));
  const results = await Promise.allSettled([
    api.removeComment(article, user, ids[0]),
    second.removeComment(article, user, ids[0]),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.find((result) => result.status === "rejected").reason.statusCode, 404);
});
