import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { load } from "cheerio";
import { makeFeeds } from "../scripts/feeds.mjs";

const site = {
  profile: { name: "k3rn & 나", bio: '한글 <소개> "인용"', avatar: "/images/cat.webp", links: [] },
  aboutHtml: "<h1>나의 공간</h1><p>소개글입니다.</p>",
  posts: [],
};
const article = {
  url: "/posts/first-post/", title: '한글 & <글> "제목"', description: "노트 & 기록",
  published: "2026-12-15", category: "책 & 글", tags: ["한글", '따옴표"'], pinned: false,
  image: "", html: '<p>본문입니다. <a href="/about/">소개</a></p><img src="photo.jpg">',
};
const xml = (files, path) => load(files.get(path).toString(), { xml: true });
const count = (files) => JSON.parse(files.get("/pagefind/pagefind-entry.json")).languages.ko.page_count;

test("빈 블로그의 RSS와 Atom은 글이 없고 소개만 검색할 수 있다", async () => {
  const files = await makeFeeds(site, process.cwd());
  assert.ok([...files.values()].every(Buffer.isBuffer));
  assert.equal(xml(files, "/rss.xml")("item").length, 0);
  assert.equal(xml(files, "/atom.xml")("entry").length, 0);
  const links = xml(files, "/sitemap-0.xml")("loc").toArray().map((node) => node.children[0].data);
  assert.ok(links.includes("https://k3rn.c01.kr/about/"));
  assert.ok(!links.some((link) => link.includes("/posts/")));
  assert.equal(count(files), 1);
  assert.ok(files.has("/pagefind/pagefind.js"));
  assert.ok(files.has("/pagefind/pagefind-worker.js"));
  assert.ok([...files.keys()].some((key) => key.startsWith("/pagefind/index/")));
  assert.ok([...files.keys()].some((key) => key.endsWith(".pf_meta")));
  assert.ok([...files.keys()].some((key) => key.endsWith(".pagefind")));
});

test("한글과 특수문자, 본문 상대 경로와 최신 날짜를 보존한다", async () => {
  const older = { ...article, title: "고정", url: "/posts/pinned/", published: "2026-11-01", pinned: true };
  const files = await makeFeeds({ ...site, posts: [older, article] }, process.cwd());
  const rss = xml(files, "/rss.xml");
  const atom = xml(files, "/atom.xml");
  const url = "https://k3rn.c01.kr/posts/first-post/";
  assert.equal(rss("channel > title").text(), site.profile.name);
  assert.equal(rss("channel > description").text(), site.profile.bio);
  assert.equal(rss("item").length, 2);
  assert.equal(rss("item").last().find("title").text(), article.title);
  assert.equal(rss("item").last().find("guid").text(), url);
  assert.equal(rss("item").last().find("description").text(), article.description);
  assert.equal(atom("entry").last().find("title").text(), article.title);
  assert.equal(atom("entry").last().find("id").text(), url);
  assert.equal(atom("entry").last().find("category").last().attr("term"), '따옴표"');
  assert.equal(atom("feed > updated").text(), "2026-12-15T00:00:00.000Z");
  const body = atom("entry").last().find("content").text();
  assert.ok(body.includes('href="https://k3rn.c01.kr/about/"'));
  assert.ok(body.includes(`src="${url}photo.jpg"`));
  assert.ok(xml(files, "/sitemap-0.xml")("loc").text().includes(url));
  assert.equal(count(files), 3);
  const fragments = [...files].filter(([name]) => name.endsWith(".pf_fragment")).map(([, data]) => {
    const text = gunzipSync(data).toString();
    return JSON.parse(text.slice(text.indexOf("{")));
  });
  assert.deepEqual(fragments.map((fragment) => fragment.url).sort(), ["/about/", article.url, older.url]);
  const first = fragments.find((fragment) => fragment.url === article.url);
  assert.equal(first.meta.title, article.title);
  assert.match(first.content, /본문입니다/);
});

test("동시 갱신과 후속 갱신에서 이전 색인 데이터가 섞이지 않는다", async () => {
  const [full, empty] = await Promise.all([
    makeFeeds({ ...site, posts: [article] }, process.cwd()), makeFeeds(site, process.cwd()),
  ]);
  assert.equal(count(full), 2);
  assert.equal(count(empty), 1);
  assert.equal(count(await makeFeeds(site, process.cwd())), 1);
});
