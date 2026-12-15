import { load } from "cheerio";
import * as pagefind from "pagefind";

const SITE = "https://k3rn.c01.kr/";
const PAGES = ["/", "/about/", "/archive/", "/atom/", "/categories/", "/rss/", "/tags/"];
const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';
const escape = (value) => String(value ?? "").toWellFormed()
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&apos;");

// Feed readers do not necessarily have the article's base URL.
function articleHtml(html, url) {
  const $ = load(html, null, false);
  for (const attr of ["src", "href"]) {
    $(`[${attr}]`).each((_, node) => {
      const target = URL.parse($(node).attr(attr), url);
      if (target) $(node).attr(attr, target.href);
    });
  }
  return escape($.html());
}

function documents(profile, posts) {
  const name = escape(profile.name);
  const bio = escape(profile.bio);
  const feed = [];
  const entries = [];
  const urls = PAGES.map((path) => `<url><loc>${new URL(path, SITE)}</loc></url>`);
  let updated = 0;
  for (const post of posts) {
    const date = new Date(post.published);
    updated = Math.max(updated, date.getTime());
    const absolute = new URL(post.url, SITE);
    const link = escape(absolute.href);
    const title = escape(post.title);
    const summary = escape(post.description);
    const html = articleHtml(post.html, absolute);
    const topics = [...new Set([post.category, ...post.tags].filter(Boolean))].map(escape);
    const stamp = date.toISOString();
    feed.push(`<item><title>${title}</title><link>${link}</link><guid isPermaLink="true">${link}</guid>
<pubDate>${date.toUTCString()}</pubDate><description>${summary}</description>
${topics.map((topic) => `<category>${topic}</category>`).join("")}
<content:encoded>${html}</content:encoded></item>`);
    entries.push(`<entry><id>${link}</id><title>${title}</title><link href="${link}"/>
<published>${stamp}</published><updated>${stamp}</updated><summary>${summary}</summary>
${topics.map((topic) => `<category term="${topic}"/>`).join("")}
<content type="html">${html}</content></entry>`);
    urls.push(`<url><loc>${link}</loc></url>`);
  }
  const rss = `<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
<title>${name}</title><description>${bio}</description><link>${SITE}</link><language>ko</language>
${feed.join("\n")}</channel></rss>`;
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="ko">
<title>${name}</title><subtitle>${bio}</subtitle><id>${SITE}</id><author><name>${name}</name></author>
<link href="${SITE}"/><link href="${SITE}atom.xml" rel="self" type="application/atom+xml"/>
<updated>${new Date(updated).toISOString()}</updated>
${entries.join("\n")}</feed>`;
  const sitemap = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("\n")}</urlset>`;
  return new Map([
    ["/rss.xml", Buffer.from(XML + rss)],
    ["/atom.xml", Buffer.from(XML + atom)],
    ["/sitemap-0.xml", Buffer.from(XML + sitemap)],
  ]);
}

// The JS client shares one backend across indexes. Close it when the last
// simultaneous build finishes, including on errors, rather than on every call.
let building = 0;
export async function makeFeeds({ profile, aboutHtml, posts }, _root) {
  const output = documents(profile, posts);
  building++;
  try {
    const { index, errors } = await pagefind.createIndex({
      forceLanguage: "ko", excludeSelectors: [".katex", ".katex-display"],
    });
    if (!index || errors.length) throw new Error("검색 색인을 시작하지 못했습니다.");
    for (const page of [{ url: "/about/", title: "소개", html: aboutHtml }, ...posts]) {
      const title = `<h1 data-pagefind-meta="title">${escape(page.title)}</h1>`;
      const content = `<html lang="ko"><body>${title}${page.html}</body></html>`;
      const result = await index.addHTMLFile({ url: page.url, content });
      if (result.errors.length) throw new Error("페이지를 검색 색인에 추가하지 못했습니다.");
    }
    const result = await index.getFiles();
    if (result.errors.length) throw new Error("검색 색인을 생성하지 못했습니다.");
    for (const file of result.files) output.set("/pagefind/" + file.path, Buffer.from(file.content));
    return output;
  } finally {
    if (--building === 0) await pagefind.close();
  }
}
