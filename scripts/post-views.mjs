// The Astro shell owns the navigation, layout preferences, footer and Markdown runtime.
// The editor supplies sanitized post.html. All other fields are plain text.
const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = value => String(value ?? "").replace(/[&<>"']/g, symbol => entities[symbol]);
const postUrl = post => post.url.startsWith("/posts/") ? esc(post.url) : "/archive/";
function cover({ image }) {
  if (!image) return "";
  if (image.startsWith("/images/")) return esc(image);
  return /^https:\/\//i.test(image) && URL.canParse(image) ? esc(image) : "";
}
const archiveUrl = (key, value) => "/archive/?" + key + "=" + encodeURIComponent(value);
const tagsOf = post => [...new Set((post.tags ?? []).filter(Boolean))];

const icons = {
  date: "M4 5h16v16H4zM4 10h16M8 3v4m8-4v4",
  folder: "M3 5h7l2 2h9v12H3z",
  pin: "M8 4h8M9 4v7l-3 3v1h12v-1l-3-3V4m-3 11v6",
  arrow: "m9 6 6 6-6 6",
};
const icon = name => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;

function metadata(post) {
  const date = esc(post.published);
  const category = post.category
    ? `<a href="${archiveUrl("category", post.category)}">${esc(post.category)}</a>`
    : "미분류";
  return `<div class="live-meta">
    <span>${icon("date")}<time datetime="${date}">${date}</time></span>
    <span>${icon("folder")}${category}</span>
  </div>`;
}

function tagLinks(post) {
  const links = tagsOf(post).map(tag =>
    `<a class="m3-blog-tagbadge" href="${archiveUrl("tag", tag)}">#&nbsp;${esc(tag)}</a>`);
  return links.length ? `<div class="live-tags">${links.join("")}</div>` : "";
}

function postCard(post) {
  const href = postUrl(post);
  const image = cover(post);
  const pin = post.pinned ? `<span class="live-pin" title="고정됨">${icon("pin")}</span>` : "";
  return `<article class="m3-blog-postcard live-card">
    <div class="live-body">
      <h2><a class="m3-blog-postcard__title live-title" href="${href}" aria-label="${esc(post.title)}${post.pinned ? ", 고정됨" : ""}">${pin}${esc(post.title)}</a></h2>
      ${metadata(post)}
      ${post.description ? `<p class="live-excerpt">${esc(post.description)}</p>` : ""}
      ${tagLinks(post)}
    </div>
    <a class="${image ? "live-cover" : "live-enter"}" href="${href}" tabindex="-1" aria-hidden="true">
      ${image ? `<img src="${image}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">` : ""}${icon("arrow")}
    </a>
  </article>`;
}

function indexView(wrapper, posts, isTags) {
  const counts = new Map();
  for (const post of posts) {
    const keys = isTags ? tagsOf(post) : [post.category].filter(Boolean);
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const label = isTags ? "태그" : "카테고리";
  const panel = wrapper.children(isTags ? ".tag-index" : ".category-index");
  panel.children().not(".page-header, script").remove();
  panel.find(".page-header__subtitle").text(`${label} ${counts.size}개 · 게시글 ${posts.length}개`);
  if (!counts.size) {
    panel.append(`<p class="live-empty">아직 등록된 ${label}가 없어요.</p>`);
    return;
  }
  const rows = [...counts].sort(([a], [b]) => a.localeCompare(b, "ko")).map(([name, count]) => {
    const link = archiveUrl(isTags ? "tag" : "category", name);
    return `<li><a class="m3-state-layer" href="${link}">${isTags ? "" : icon("folder")}
      <span>${esc(name)}</span>${isTags ? "" : '<i aria-hidden="true"></i>'}<small>${count}</small>
    </a></li>`;
  });
  panel.append(`<ul class="${isTags ? "live-cloud" : "live-categories"}">${rows.join("")}</ul>`);
}

function archiveItem(post) {
  const tags = tagsOf(post);
  return `<li data-archive-item data-category="${esc(post.category)}" data-tags="${esc(JSON.stringify(tags))}">
    <a class="m3-blog-archive__item m3-state-layer" href="${postUrl(post)}">
      <time datetime="${esc(post.published)}">${esc(post.published.slice(5))}</time>
      <span class="live-archive-title">${post.category ? `<small>${esc(post.category)}</small>` : ""}${esc(post.title)}</span>
      <span class="live-archive-tags">${tags.map(tag => "#" + esc(tag)).join(" ")}</span>
    </a>
  </li>`;
}

function archiveView(posts) {
  const years = new Map();
  for (const post of posts) {
    const year = post.published.slice(0, 4);
    if (!years.has(year)) years.set(year, []);
    years.get(year).push(post);
  }
  const groups = [...years].sort(([a], [b]) => b.localeCompare(a)).map(([year, entries]) =>
    `<section data-archive-year="${esc(year)}">
      <h2>${esc(year)} <small><span data-archive-count>${entries.length}</span>개</small></h2>
      <ul>${entries.map(archiveItem).join("")}</ul>
    </section>`);
  return `<div class="live-panel" data-live-archive>
    <nav class="live-archive-nav" aria-label="아카이브 분류">
      <a href="/archive/" aria-current="page">연도별</a><a href="/categories/">카테고리</a><a href="/tags/">태그</a>
    </nav>
    <div data-archive-filter hidden><span data-archive-label></span><a href="/archive/">전체 보기</a></div>
    ${groups.join("")}
    <p class="live-empty" data-archive-empty${posts.length ? " hidden" : ""}>${posts.length ? "조건에 맞는 글이 없어요." : "아직 공개된 글이 없어요."}</p>
  </div>`;
}

function detailView(post) {
  const image = cover(post);
  return `<div class="live-detail"><article class="post-card live-panel">
    <h1 class="live-title" data-pagefind-body data-pagefind-meta="title">${esc(post.title)}</h1>
    ${metadata(post)}${tagLinks(post)}
    ${image ? `<img id="post-cover" src="${image}" alt="" referrerpolicy="no-referrer">` : ""}
    <div class="prose dark:prose-invert prose-base !max-w-none custom-md markdown-content" data-pagefind-body>${post.html}</div>
  </article></div>`;
}

export function renderPostViews($, path, posts) {
  const wrapper = $("#content-wrapper");
  if (path === "/") {
    wrapper.children(".m3-blog-pagination, .live-empty").remove();
    wrapper.find("#post-list").html(posts.map(postCard).join(""));
    if (!posts.length) wrapper.prepend('<p class="live-panel live-empty">아직 공개된 글이 없어요.</p>');
  } else if (path === "/categories/" || path === "/tags/") {
    indexView(wrapper, posts, path === "/tags/");
  } else if (path === "/archive/") {
    wrapper.children("astro-island, [data-live-archive]").remove();
    wrapper.prepend(archiveView(posts));
  } else if (path.startsWith("/posts/")) {
    const post = posts.find(entry => entry.url === path);
    if (!post) return false;
    const main = $("#swup-container");
    main.attr("data-current-page", "post").attr("data-current-post-category", post.category || "");
    main.attr("data-has-comments", "true");
    const about = wrapper.children().not(".footer, script");
    // The about-page shell nests its Markdown initializer inside the original card.
    wrapper.prepend(about.find("script").remove());
    about.remove();
    wrapper.prepend(detailView(post));
  } else {
    return false;
  }
  return true;
}
