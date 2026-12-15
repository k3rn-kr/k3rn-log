import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { renderer, renderMarkdown } from "./live-site.mjs";
import { createCommunity } from "./community.mjs";
import { createEditor } from "./editor.mjs";

const domain = "k3rn.c01.kr";
const loopback = "127.0.0.1";
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'self'; img-src 'self' blob: data: https:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

function send(res, data, status = 200) {
  res.writeHead(status, { ...privateHeaders, "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function handleErrors(handler) {
  return (req, res) => handler(req, res).catch((err) => {
    if (res.headersSent) return res.destroy();
    const known = err.statusCode >= 400 && err.statusCode < 500;
    if (!known) console.error("Blog request failed:", err.code ?? err.name);
    send(res, { error: known ? err.message : "처리하지 못했습니다. 잠시 후 다시 시도해 주세요." },
      known ? err.statusCode : 500);
  });
}

async function readJson(req, origin, limit = 16384) {
  if (req.headers.origin !== origin) fail(403, "현재 블로그에서 다시 시도해 주세요.");
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
    fail(415, "JSON 요청이 필요합니다.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail(413, "입력한 내용이나 사진이 너무 큽니다.");
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch {}
  if (!data || typeof data !== "object" || Array.isArray(data)) fail(400, "입력 형식을 확인해 주세요.");
  return data;
}

const cookieName = (secure) => secure ? "__Host-k3rn" : "k3rn_local";
function isNativeApi(path, headers) {
  // Browser requests stay on the cookie + Origin path even if they include the app header.
  return path.startsWith("/api/") && headers["x-k3rn-app"] === "native"
    && !Object.keys(headers).some(key => /^(origin$|referer$|sec-fetch-|sec-ch-ua)/.test(key));
}

function setCookie(res, secure, token = "") {
  res.setHeader("Set-Cookie", cookieName(secure) + "=" + token +
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + (token ? 604800 : 0) + (secure ? "; Secure" : ""));
}

function rateLimiter() {
  const buckets = new Map();
  return (key, max, interval) => {
    const now = Date.now();
    if (buckets.size > 2048) {
      for (const [k, slot] of buckets) if (slot.until <= now) buckets.delete(k);
      if (buckets.size > 4096) fail(429, "요청이 많습니다. 잠시 후 시도해 주세요.");
    }
    let slot = buckets.get(key);
    if (!slot || now >= slot.until) {
      slot = { count: 0, until: now + interval };
      buckets.set(key, slot);
    }
    if (++slot.count > max) fail(429, "요청이 많습니다. 잠시 후 시도해 주세요.");
  };
}

function adminFile(res, file) {
  const content = readFileSync(new URL("../admin/" + file, import.meta.url));
  const type = { html: "text/html", css: "text/css", js: "text/javascript" }[file.split(".").at(-1)];
  res.writeHead(200, { ...privateHeaders, "Content-Type": type + "; charset=utf-8" });
  res.end(content);
}

// Only this second loopback listener can activate the single reserved owner account.
async function setupRequest(req, res, store, local) {
  const host = loopback + ":" + req.socket.localPort;
  if (req.headers.host !== host || Object.keys(req.headers).some((key) =>
    /^(cf-|forwarded$|x-forwarded-)/i.test(key))) fail(403, "이 PC에서 직접 접속해 주세요.");
  if (req.method === "GET" && req.url === "/") return adminFile(res, "setup.html");
  if (req.method === "GET" && req.url === "/images/dusk-mobile.webp") {
    const image = readFileSync(new URL("../public/images/dusk-mobile.webp", import.meta.url));
    res.writeHead(200, { ...privateHeaders, "Content-Type": "image/webp" });
    return res.end(image);
  }
  if (req.method === "GET" && req.url === "/setup.js") return adminFile(res, "setup.js");
  if (req.method === "GET" && req.url === "/manage.css") return adminFile(res, "manage.css");
  if (req.method === "POST" && req.url === "/setup") {
    const { password } = await readJson(req, "http://" + host);
    const account = await store.setup(password);
    setCookie(res, false, account.token);
    send(res, { user: account.user });
    local.close();
    return;
  }
  fail(404, "요청한 화면을 찾지 못했습니다.");
}

export async function createBlog(root, db) {
  const store = await createCommunity(db);
  const editor = await createEditor(db, renderer(root));
  const limit = rateLimiter();
  let activeLogins = 0;

  const local = await store.needsSetup() ? createServer(handleErrors((req, res) =>
    setupRequest(req, res, store, local))) : null;

  const server = createServer(handleErrors(async (req, res) => {
    const host = req.headers.host;
    const secure = host === domain;
    const port = req.socket.localPort;
    if (!secure && host !== loopback + ":" + port && host !== "localhost:" + port) {
      fail(403, "사용할 수 없는 주소입니다.");
    }
    if (!secure && (req.headers["cf-ray"] || req.headers["x-forwarded-host"])) fail(403, "블로그 도메인을 확인해 주세요.");
    const origin = (secure ? "https://" : "http://") + host;
    const url = new URL(req.url, origin);
    const path = url.pathname;
    const get = req.method === "GET";
    const post = req.method === "POST";
    if (secure && req.headers["x-forwarded-proto"] === "http") {
      res.writeHead(308, { Location: origin + path + url.search });
      return res.end();
    }
    const site = editor.current();
    if (!path.startsWith("/api/") && !path.startsWith("/manage/") && path !== "/manage") {
      if (!get && req.method !== "HEAD") fail(405, "지원하지 않는 요청입니다.");
      return site.serve(req, res);
    }
    if (get && path === "/api/mobile") return send(res, site.mobile);
    const native = isNativeApi(path, req.headers);
    const json = (limit) => readJson(req, native ? undefined : origin, limit);
    const prefix = cookieName(secure) + "=";
    const token = native
      ? /^Bearer ([\w-]+)$/i.exec(req.headers.authorization)?.[1]
      : req.headers.cookie?.split(/;\s*/).find((part) => part.startsWith(prefix))?.slice(prefix.length);
    const user = await store.getUser(token);
    if (get && path === "/api/me") return send(res, { user });
    if (get && path === "/manage") {
      res.writeHead(302, { ...privateHeaders, Location: "/manage/" });
      return res.end();
    }
    if (get && path === "/manage/") return adminFile(res, user?.role === "admin" ? "manage.html" : "login.html");
    if (get && path === "/manage/manage.css") return adminFile(res, "manage.css");
    if (get && path === "/manage/login.js") return adminFile(res, "login.js");
    if (get && path === "/api/comments") {
      return send(res, { comments: await store.listComments(site.postKey(url.searchParams.get("post")), user) });
    }
    if (path.startsWith("/api/owner/") || path === "/manage/manage.js") {
      if (user?.role !== "admin") fail(user ? 403 : 401, "관리자 로그인이 필요합니다.");
      if (get && path === "/manage/manage.js") return adminFile(res, "manage.js");
      if (get && path === "/api/owner/state") return send(res, await editor.read());
      if (post && path === "/api/owner/preview") {
        const { about } = await json(650000);
        if (typeof about !== "string" || about.length > 200000) fail(400, "소개 글을 확인해 주세요.");
        return send(res, { html: renderMarkdown(about) });
      }
      if (post && /^\/api\/owner\/(profile|about|delete|restore|post)$/.test(path)) {
        const action = path.split("/").at(-1);
        const body = await json(action === "profile" ? 6 * 1024 * 1024 : 650000);
        return send(res, await editor.change(action, body));
      }
    }
    if (!post) fail(404, "요청을 찾을 수 없습니다.");
    const input = await json();
    if (path === "/api/login" || path === "/api/register") {
      const client = secure && req.headers["cf-connecting-ip"] || req.socket.remoteAddress;
      limit(path + ":" + client, path === "/api/register" ? 6 : 15, 5 * 60000);
      if (activeLogins >= 3) fail(429, "잠시 후 다시 로그인해 주세요.");
      activeLogins++;
      try {
        const action = path === "/api/login" ? "login" : "register";
        const account = await store[action](input.username, input.password);
        await store.logout(token);
        if (native) return send(res, { user: account.user, token: account.token });
        setCookie(res, secure, account.token);
        return send(res, { user: account.user });
      } finally {
        activeLogins--;
      }
    }
    if (path === "/api/logout") {
      await store.logout(token);
      if (!native) setCookie(res, secure);
      return send(res, { user: null });
    }
    if (path === "/api/comments" || path === "/api/comments/delete") {
      if (!user) fail(401, "로그인 후 이용해 주세요.");
      const key = site.postKey(input.post);
      if (path === "/api/comments") {
        limit("comment:" + user.id, 8, 60000);
        await store.addComment(key, user, input.text);
      } else await store.removeComment(key, user, input.id);
      return send(res, { comments: await store.listComments(key, user) });
    }
    fail(404, "요청을 찾을 수 없습니다.");
  }));
  server.on("close", () => {
    local?.close();
  });
  return { server, local };
}
