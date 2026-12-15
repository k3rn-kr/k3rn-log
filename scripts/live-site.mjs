import { readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { load } from "cheerio";
import { icons } from "@iconify-json/simple-icons";
import MarkdownIt from "markdown-it";
import sanitizeHtml from "sanitize-html";
import sirv from "sirv";
import { renderPostViews } from "./post-views.mjs";
import { makeFeeds } from "./feeds.mjs";

const md = new MarkdownIt({ html: false });
export const renderMarkdown = text => sanitizeHtml(md.render(text), {
  allowedTags: [...sanitizeHtml.defaults.allowedTags, "img", "s", "del"],
  allowedAttributes: { a: ["href", "title"], img: ["src", "alt", "title", "loading", "referrerpolicy"], code: ["class"] },
  allowedSchemes: ["https", "http", "mailto"],
  allowedSchemesByTag: { img: ["https"] },
  allowProtocolRelative: false,
  transformTags: { img: sanitizeHtml.simpleTransform("img", { loading: "lazy", referrerpolicy: "no-referrer" }) },
});

const social = new Map([
  ["spotify.com", ["spotify", "Spotify"]], ["github.com", ["github", "GitHub"]],
  ["instagram.com", ["instagram", "Instagram"]], ["youtube.com", ["youtube", "YouTube"]],
  ["youtu.be", ["youtube", "YouTube"]], ["discord.com", ["discord", "Discord"]],
  ["discord.gg", ["discord", "Discord"]], ["x.com", ["x", "X"]], ["twitter.com", ["x", "X"]],
  ["threads.net", ["threads", "Threads"]], ["twitch.tv", ["twitch", "Twitch"]],
  ["bsky.app", ["bluesky", "Bluesky"]], ["soundcloud.com", ["soundcloud", "SoundCloud"]],
]);

function personalize($, profile) {
  $(".m3-profile__name").text(profile.name);
  $(".m3-profile__bio").text(profile.bio);
  $('meta[name="author"]').attr("content", profile.name);
  $('img[alt="Profile Image of the Author"]').attr("src", profile.avatar).removeAttr("srcset");
  const links = $(".m3-profile__links");
  for (const href of profile.links) {
    const host = new URL(href).hostname;
    const key = [...social.keys()].find(domain => host === domain || host.endsWith("." + domain));
    const [symbol, label] = social.get(key) ?? ["", host];
    const glyph = icons.icons[symbol]?.body ?? '<path d="M4 12h16M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20m0 0q-9 10 0 20q9-10 0-20" fill="none" stroke="currentColor" stroke-width="1.8"/>';
    const link = $('<a class="live-social" rel="me noopener noreferrer" target="_blank"></a>');
    link.attr({ href, title: label, "aria-label": label });
    link.html('<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">' + glyph + '</svg>');
    links.append(link);
  }
}

function taxonomy($, posts) {
  const categories = new Map(), tags = new Set();
  for (const post of posts) {
    if (post.category) categories.set(post.category, (categories.get(post.category) ?? 0) + 1);
    for (const tag of post.tags) tags.add(tag);
  }
  const bar = $(".category-bar-list").empty(), list = $(".m3-blog-categorylist").empty();
  const cloud = $(".m3-blog-taglist").empty();
  list.closest(".sidebar-widget").toggleClass("live-empty-widget", !categories.size);
  cloud.closest(".sidebar-widget").toggleClass("live-empty-widget", !tags.size);
  for (const [name, n] of categories) {
    const link = $('<a class="live-category"></a>').attr("href", "/archive/?category=" + encodeURIComponent(name)).text(name);
    link.append($("<small/>").text(String(n)));
    list.append(link);
    bar.append(link.clone());
  }
  for (const name of tags) {
    cloud.append($('<a class="live-tag"></a>').attr("href", "/archive/?tag=" + encodeURIComponent(name)).text(name));
  }
}

const pagePaths = ["/", "/archive/", "/about/", "/tags/", "/categories/", "/rss/", "/atom/"];
const types = {
  ".xml": "application/xml; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".js": "text/javascript; charset=utf-8", ".webp": "image/webp", ".html": "text/html; charset=utf-8",
};
function output(res, bytes, type, status = 200) {
  res.writeHead(status, {
    "Content-Type": types[type] || "application/octet-stream",
    "Content-Length": bytes.length,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(bytes);
}

function pageKey(path) {
  try {
    const decoded = decodeURIComponent(path).normalize("NFC").replace(/\/index\.html$/, "/");
    return decoded.endsWith("/") ? decoded : decoded + "/";
  } catch { return ""; }
}

// Astro supplies the Shirone chrome. Only public MongoDB entries are rendered.
// Pages are rendered once per revision. An edit swaps the view for all routes at once.
export function renderer(root) {
  const dist = join(root, "dist");
  const templates = new Map(pagePaths.map(path =>
    [path, readFileSync(join(dist, path, "index.html"), "utf8")]));
  const notFound = readFileSync(join(dist, "404.html"), "utf8");
  const assets = sirv(dist, { etag: true, maxAge: 0 });

  return async ({ profile, photo, about, entries }) => {
    const { name, bio, avatar, links } = profile;
    const publishedPosts = entries.filter(entry => !entry.deletedAt && !entry.draft && !entry.hidden)
      .map(({ id, url, title, description, published, category, tags, pinned, image, body }) =>
        ({ id, url, title, description, published, category, tags, pinned, image, body }));
    const posts = publishedPosts.map(({ body, ...fields }) => ({ ...fields, html: renderMarkdown(body) }));
    const byUrl = new Map(posts.map(post => [post.url, post]));
    const aboutHtml = renderMarkdown(about);
    const generated = await makeFeeds({ profile, aboutHtml, posts }, root);
    const cache = new Map();
    function page(path) {
      if (cache.has(path)) return cache.get(path);
      const post = byUrl.get(path);
      const $ = load(post ? templates.get("/about/") : templates.get(path) || notFound);
      personalize($, profile);
      taxonomy($, posts);
      if (path === "/about/") {
        $("#content-wrapper .prose").first().html(aboutHtml);
      } else renderPostViews($, path, posts);
      if (post) {
        $("title").text(post.title + " - k3rn");
        $("body").attr("data-current-page", "post");
        const href = new URL(path, "https://k3rn.c01.kr").href;
        $('link[rel="canonical"]').attr("href", href);
        $('meta[property="og:url"],meta[name="twitter:url"]').attr("content", href);
        $('meta[property="og:title"],meta[name="twitter:title"]').attr("content", post.title);
        $('meta[property="og:type"]').attr("content", "article");
        $('meta[name="description"],meta[property="og:description"],meta[name="twitter:description"]').attr("content", post.description);
        $("#swup-container").attr({ "data-banner-title": post.title, "data-banner-description": post.description, "data-banner-date": post.published });
        $(".banner-stage__context-title").text(post.title);
        $('a[href="/about/"]').removeAttr("aria-current");
      }
      const result = Buffer.from($.html());
      if (cache.size >= 64) cache.delete(cache.keys().next().value);
      cache.set(path, result);
      return result;
    }

    return {
      mobile: { profile: { name, bio, avatar, links }, about, posts: publishedPosts },
      postKey(value) {
        const key = typeof value === "string" && pageKey(value);
        if (!byUrl.has(key)) throw Object.assign(new Error("게시된 글을 찾지 못했습니다."), { statusCode: 404 });
        return key;
      },
      serve(req, res) {
        const path = new URL(req.url, "http://localhost").pathname;
        if (photo && path === profile.avatar) return output(res, photo, ".webp");
        if (generated.has(path)) return output(res, generated.get(path), extname(path));
        const key = pageKey(path);
        if (templates.has(key) || byUrl.has(key)) return output(res, page(key), ".html");
        if (/^\/(_astro|assets|images)\//.test(path) || ["/robots.txt", "/sitemap-index.xml"].includes(path)) {
          if (!/^\/images\/avatar-/.test(path)) return assets(req, res);
        }
        return output(res, page("/404.html"), ".html", 404);
      },
    };
  };
}
