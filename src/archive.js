function filterArchive() {
  const root = document.querySelector("[data-live-archive]");
  if (!root) return;
  const params = new URLSearchParams(location.search);
  const category = params.get("category");
  const tag = params.get("tag");
  const label = [category, tag && "#" + tag].filter(Boolean).join(" · ");
  root.querySelector("[data-archive-filter]").hidden = !label;
  root.querySelector("[data-archive-label]").textContent = label;
  let total = 0;
  for (const group of root.querySelectorAll("[data-archive-year]")) {
    let count = 0;
    for (const row of group.querySelectorAll("[data-archive-item]")) {
      row.hidden = !!((category && row.dataset.category !== category) ||
        (tag && !JSON.parse(row.dataset.tags).includes(tag)));
      if (!row.hidden) count++;
    }
    group.hidden = !count;
    group.querySelector("[data-archive-count]").textContent = count;
    total += count;
  }
  root.querySelector("[data-archive-empty]").hidden = total > 0;
}
filterArchive();
document.addEventListener("swup:page:view", filterArchive);
window.addEventListener("popstate", filterArchive);
