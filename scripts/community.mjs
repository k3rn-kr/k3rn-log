import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const hashToken = (token) => createHash("sha256").update(token).digest("hex");
const validToken = (token) => typeof token === "string" && /^[\w-]{43}$/.test(token);
const canDelete = (viewer, authorId) => viewer?.role === "admin" || viewer?.id === authorId;

function failure(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

function accountName(input) {
  const name = typeof input === "string" ? input.trim().normalize("NFC") : "";
  if (!/^[가-힣a-zA-Z0-9_]{2,20}$/.test(name)) {
    throw failure(400, "아이디는 한글, 영문, 숫자, 밑줄로 2~20자까지 사용할 수 있습니다.");
  }
  return name;
}

function checkPassword(password, minimum) {
  const length = typeof password === "string" && password.length <= 256
    && password.isWellFormed() && password.trim() ? [...password].length : 0;
  if (length < minimum || length > 128) {
    throw failure(400, `비밀번호는 ${minimum}~128자로 입력해 주세요.`);
  }
}

// Keep the work off the request thread. Each derivation uses about 32 MiB.
function passwordHash(password, salt) {
  return derive(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
}

const admin = { _id: 1, key: "k3rn", role: "admin" };
const active = { passwordHash: { $ne: null } };

export async function createCommunity(db) {
  const users = db.collection("users");
  const sessions = db.collection("sessions");
  const comments = db.collection("comments");
  const counters = db.collection("counters");
  await Promise.all([
    users.createIndex({ key: 1 }, { unique: true }),
    sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    comments.createIndex({ post: 1, _id: -1 }),
    counters.updateOne({ _id: "users" }, { $max: { seq: 1 } }, { upsert: true }),
  ]);
  await users.updateOne(admin, {
    $setOnInsert: { username: "k3rn", salt: null, passwordHash: null },
  }, { upsert: true });

  async function nextId(collection) {
    const counter = await counters.findOneAndUpdate(
      { _id: collection }, { $inc: { seq: 1 } },
      { upsert: true, returnDocument: "after", includeResultMetadata: false },
    );
    return counter.seq;
  }

  async function requireUser(user) {
    const account = Number.isSafeInteger(user?.id) && await users.findOne(
      { _id: user.id, ...active }, { projection: { role: 1 } },
    );
    if (!account) throw failure(401, "로그인이 필요합니다.");
    return { id: account._id, role: account.role };
  }

  async function issueSession({ _id: id, username, role }) {
    const token = randomBytes(32).toString("base64url");
    await sessions.insertOne({
      _id: hashToken(token), userId: id, expiresAt: new Date(Date.now() + SESSION_MS),
    });
    return { user: { id, username, role }, token };
  }

  async function needsSetup() {
    return !!await users.findOne({ ...admin, passwordHash: null }, { projection: { _id: 1 } });
  }

  async function setup(password) {
    checkPassword(password, 12);
    const salt = randomBytes(16);
    const hash = await passwordHash(password, salt);
    // Only the first concurrent request can match the unconfigured account.
    const account = await users.findOneAndUpdate(
      { ...admin, passwordHash: null }, { $set: { salt, passwordHash: hash } },
      { projection: { username: 1, role: 1 }, includeResultMetadata: false },
    );
    if (!account) throw failure(409, "관리자 계정이 이미 설정되었습니다.");
    return issueSession(account);
  }

  async function register(username, password) {
    const name = accountName(username);
    checkPassword(password, 10);
    const salt = randomBytes(16);
    const hash = await passwordHash(password, salt);
    const member = {
      _id: await nextId("users"), username: name, key: name.toLowerCase(),
      role: "member", salt, passwordHash: hash,
    };
    try {
      await users.insertOne(member);
    } catch (error) {
      if (error.code === 11000 && error.keyPattern?.key) {
        throw failure(409, "이미 사용 중인 아이디입니다.");
      }
      throw error;
    }
    return issueSession(member);
  }

  async function login(username, password) {
    const key = accountName(username).toLowerCase();
    checkPassword(password, 1);
    const account = await users.findOne({ key }, { promoteBuffers: true });
    // Do the same work for missing accounts and an unconfigured administrator.
    const hash = await passwordHash(password, account?.salt ?? randomBytes(16));
    const matches = timingSafeEqual(hash, account?.passwordHash ?? Buffer.alloc(32));
    if (!matches || !account?.passwordHash) {
      throw failure(401, "아이디 또는 비밀번호가 올바르지 않습니다.");
    }
    return issueSession(account);
  }

  async function getUser(token) {
    if (!validToken(token)) return null;
    // The TTL monitor is asynchronous. Expired sessions must fail immediately.
    return sessions.aggregate([
      { $match: { _id: hashToken(token), expiresAt: { $gt: new Date() } } },
      { $lookup: { from: "users", localField: "userId", foreignField: "_id", as: "user" } },
      { $unwind: "$user" },
      { $match: { "user.passwordHash": { $ne: null } } },
      { $project: { _id: 0, id: "$user._id", username: "$user.username", role: "$user.role" } },
    ]).next();
  }

  async function logout(token) {
    if (validToken(token)) await sessions.deleteOne({ _id: hashToken(token) });
  }

  async function listComments(post, user) {
    const [viewer, recent] = await Promise.all([
      user ? requireUser(user) : null,
      comments.aggregate([
        { $match: { post } },
        { $sort: { _id: -1 } },
        { $limit: 100 },
        { $lookup: { from: "users", localField: "authorId", foreignField: "_id", as: "author" } },
        { $unwind: "$author" },
        { $project: {
          _id: 0, id: "$_id", authorId: 1, text: 1, createdAt: 1,
          username: "$author.username", role: "$author.role",
        } },
      ]).toArray(),
    ]);
    return recent.reverse().map(({ authorId, ...comment }) => ({
      ...comment, canDelete: canDelete(viewer, authorId),
    }));
  }

  async function addComment(post, user, text) {
    const author = await requireUser(user);
    const value = typeof text === "string" ? text.trim().replace(/\r\n?/g, "\n") : "";
    if (!value || !value.isWellFormed() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
        || value.length > 3000 || [...value].length > 1500) {
      throw failure(400, "댓글은 1~1500자의 텍스트로 입력해 주세요.");
    }
    const id = await nextId("comments");
    await comments.insertOne({
      _id: id, post, authorId: author.id, text: value, createdAt: new Date().toISOString(),
    });
    return id;
  }

  async function removeComment(post, user, id) {
    const viewer = await requireUser(user);
    if (!Number.isSafeInteger(id) || id <= 0) throw failure(400, "잘못된 댓글 번호입니다.");
    const target = { _id: id, post };
    const result = await comments.deleteOne(
      viewer.role === "admin" ? target : { ...target, authorId: viewer.id },
    );
    if (result.deletedCount) return;
    if (await comments.findOne(target, { projection: { _id: 1 } })) {
      throw failure(403, "댓글을 삭제할 권한이 없습니다.");
    }
    throw failure(404, "댓글을 찾을 수 없습니다.");
  }

  return {
    needsSetup, setup, register, login, getUser, logout,
    listComments, addComment, removeComment,
  };
}
