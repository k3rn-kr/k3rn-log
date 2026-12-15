const $ = (id) => document.getElementById(id);
let state;
let avatar;
let saving = false;
let postEditor;
let previewRequest = 0;

function message(text, type = "") {
  $("status").textContent = text;
  $("status").className = type;
  if (text) $("status").scrollIntoView({ block: "nearest" });
}

async function api(path, data) {
  const res = await fetch("/api/" + path, {
    cache: "no-store",
    ...(data !== undefined && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error("관리자 로그인이 필요해요. 작성 중인 내용을 복사하고 다시 로그인해 주세요.");
  }
  const result = await res.json();
  if (!res.ok) throw new Error(result.error);
  return result;
}

const postValues = () => JSON.stringify([...new FormData($("post-form"))]);
const unsavedPost = () => postEditor && postEditor.initial !== postValues();

function showCategoryInput() {
  const custom = $("category-custom").selected;
  $("category-new").hidden = $("category-name").disabled = !custom;
  if (custom) $("category-name").focus();
}

$("post-category").onchange = showCategoryInput;

function resetCategory(current = "") {
  const names = new Set(["개발", "일상", "노트"]);
  for (const post of [...state.posts, ...state.trash]) {
    const name = post.category?.trim();
    if (name) names.add(name);
  }
  $("category-options").replaceChildren(...Array.from(names, name => new Option(name, name)));
  $("post-category").value = current.trim();
  $("category-name").value = "";
  showCategoryInput();
}

function startPost(item) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
  $("editor-title").textContent = item ? "글 수정" : "새 글 쓰기";
  $("publish-post").textContent = item && !item.draft ? "수정 발행" : "발행";
  for (const key of ["title", "body", "description", "image"]) {
    $("post-" + key).value = item?.[key] ?? "";
  }
  resetCategory(item?.category);
  $("post-published").value = item?.published || today;
  $("post-tags").value = (item?.tags ?? []).join(", ");
  $("post-pinned").checked = Boolean(item?.pinned);
  postEditor = { hash: location.hash, item, initial: postValues() };
  postMode(false);
}

function showPanel() {
  if (postEditor && location.hash !== postEditor.hash) {
    if (saving || (unsavedPost() && !confirm("저장하지 않은 글이 있어요. 변경 내용을 버리고 이동할까요?"))) {
      history.replaceState(null, "", postEditor.hash);
      return;
    }
    postEditor = undefined;
    previewRequest++;
  }
  const [key, id] = location.hash.slice(1).split("/");
  let selected = ["profile", "about", "write-post", "posts", "trash"].includes(key) ? key : "profile";
  if (state && !saving) message("");
  if (selected === "write-post" && state && !postEditor) {
    const item = id && state.posts.find((post) => encodeURIComponent(post.id) === id);
    if (id && !item) {
      selected = "posts";
      history.replaceState(null, "", "#posts");
      message("수정할 글을 찾지 못했어요.", "error");
    } else {
      startPost(item || undefined);
    }
  }
  for (const section of document.querySelectorAll(".panel")) section.hidden = section.id !== selected;
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#" + selected) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (state && !$("panels").hidden) window.scrollTo(0, 0);
}

function previewProfile() {
  $("name-preview").textContent = $("name").value || state.profile.name;
  $("bio-preview").textContent = $("bio").value;
  const src = avatar === null ? "/images/cat.webp" : avatar || state.profile.avatar;
  $("photo").src = $("avatar-preview").src = src;
}

function profileLinks() {
  return Array.from($("link-list").querySelectorAll("input"), input => input.value.trim()).filter(Boolean);
}

function updateLinkControls() {
  const rows = $("link-list").children;
  $("add-link").disabled = rows.length >= 8;
  Array.from(rows).forEach((row, index) => {
    const label = "프로필 링크 " + (index + 1);
    row.querySelector("input").setAttribute("aria-label", label);
    row.querySelector("button").setAttribute("aria-label", label + " 삭제");
  });
}

function addLink(value = "") {
  const row = document.createElement("div");
  const input = document.createElement("input");
  input.type = "url";
  input.placeholder = "https://";
  input.spellcheck = false;
  input.value = value;
  input.setAttribute("aria-describedby", "link-help");
  input.oninput = () => {
    input.setCustomValidity(!input.value || /^https:\/\//i.test(input.value)
      ? "" : "https://로 시작하는 주소를 입력해 주세요.");
  };
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "danger";
  remove.textContent = "삭제";
  remove.onclick = () => {
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    updateLinkControls();
    (next?.querySelector("input") || $("add-link")).focus();
  };
  row.append(input, remove);
  $("link-list").append(row);
  updateLinkControls();
  return input;
}

$("add-link").onclick = () => addLink().focus();

function resetProfile() {
  avatar = undefined;
  $("upload").value = "";
  $("download-photo").href = state.profile.avatar;
  $("name").value = state.profile.name;
  $("bio").value = state.profile.bio;
  $("link-list").replaceChildren();
  for (const link of state.profile.links ?? []) addLink(link);
  updateLinkControls();
  previewProfile();
}

function editMode() {
  $("content").hidden = false;
  $("rendered").hidden = true;
  $("write").setAttribute("aria-pressed", "true");
  $("show-preview").setAttribute("aria-pressed", "false");
}

function resetAbout() {
  $("content").value = state.about;
  editMode();
}

function renderList(removed) {
  const list = $(removed ? "trash-list" : "post-list");
  const items = removed ? state.trash : state.posts;
  $(removed ? "trash-count" : "post-count").textContent = items.length;
  list.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("li");
    empty.textContent = removed ? "휴지통이 비어 있어요." : "등록된 글이 없어요.";
    list.append(empty);
  }
  for (const item of items) {
    const row = document.createElement("li");
    const details = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = item.title;
    const date = document.createElement("small");
    const info = removed ? new Date(item.deletedAt).toLocaleDateString("ko-KR") + " 삭제" :
      [item.draft ? "초안" : "게시됨", item.published, item.category, item.pinned && "고정"].filter(Boolean).join(" · ");
    date.textContent = info;
    const btn = document.createElement("button");
    btn.className = removed ? "secondary" : "danger";
    btn.textContent = removed ? "복원" : "삭제";
    btn.addEventListener("click", () => {
      const dialog = $("confirmation");
      $("question").textContent = removed ? "이 글을 복원할까요?" : "이 글을 휴지통으로 옮길까요?";
      $("target").textContent = item.title;
      $("confirm").textContent = btn.textContent;
      $("confirm").className = removed ? "primary" : "delete";
      dialog.returnValue = "";
      dialog.onclose = () => {
        if (dialog.returnValue === "yes") save(removed ? "restore" : "delete", { id: item.id });
      };
      dialog.showModal();
    });
    const controls = document.createElement("div");
    controls.className = "row-actions";
    if (!removed) {
      const edit = document.createElement("a");
      edit.href = "#write-post/" + encodeURIComponent(item.id);
      edit.className = "link-button secondary";
      edit.textContent = "수정";
      controls.append(edit);
      if (!item.draft && item.url?.startsWith("/posts/")) {
        const link = document.createElement("a");
        link.href = item.url;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = item.title;
        title.replaceChildren(link);
      }
    }
    controls.append(btn);
    details.append(title, date);
    row.append(details, controls);
    list.append(row);
  }
}

async function save(action, body) {
  if (saving) return;
  saving = true;
  $("panels").inert = true;
  $("signout").disabled = true;
  message("저장 중…", "busy");
  try {
    state = await api("owner/" + action, body);
    if (action === "profile") resetProfile();
    if (action === "about") resetAbout();
    if (action === "post") {
      postEditor = undefined;
      previewRequest++;
      history.replaceState(null, "", "#posts");
      showPanel();
    }
    renderList(false);
    renderList(true);
    message({
      profile: "프로필을 저장했어요.", about: "소개 페이지를 저장했어요.",
      post: body.draft ? "초안을 임시 저장했어요." : "글을 발행했어요.",
      delete: "글을 휴지통으로 옮겼어요.", restore: "글을 복원했어요.",
    }[action], "success");
  } catch (err) {
    message(err.message, "error");
  } finally {
    saving = false;
    $("panels").inert = false;
    $("signout").disabled = false;
  }
}

$("choose-photo").onclick = () => $("upload").click();
$("upload").onchange = () => {
  const file = $("upload").files[0];
  if (!file) return;
  if (file.size > 4 * 1024 * 1024 || !["image/jpeg", "image/webp", "image/png"].includes(file.type)) {
    $("upload").value = "";
    return message("4MB 이하의 JPG, PNG, WebP 파일을 선택해 주세요.", "error");
  }
  const reader = new FileReader();
  reader.onload = () => {
    if (file !== $("upload").files[0]) return;
    avatar = reader.result;
    previewProfile();
    message("");
  };
  reader.onerror = () => message("사진을 열 수 없어요.", "error");
  reader.readAsDataURL(file);
};
$("reset-photo").onclick = () => { avatar = null; $("upload").value = ""; previewProfile(); };
$("name").oninput = $("bio").oninput = previewProfile;
$("profile-form").onreset = (event) => { event.preventDefault(); resetProfile(); message(""); };
$("profile-form").onsubmit = (event) => {
  event.preventDefault();
  save("profile", { name: $("name").value.trim(), bio: $("bio").value, avatar, links: profileLinks() });
};
$("about-form").onreset = (event) => { event.preventDefault(); resetAbout(); message(""); };
$("about-form").onsubmit = (event) => {
  event.preventDefault();
  save("about", { about: $("content").value });
};
$("write").onclick = editMode;
$("show-preview").onclick = async () => {
  try {
    const result = await api("owner/preview", { about: $("content").value });
    // Only the HTML-disabled Markdown renderer on the owner endpoint creates this markup.
    $("rendered").innerHTML = result.html;
    $("content").hidden = true;
    $("rendered").hidden = false;
    $("write").setAttribute("aria-pressed", "false");
    $("show-preview").setAttribute("aria-pressed", "true");
  } catch (err) { message(err.message, "error"); }
};

function postMode(preview) {
  previewRequest++;
  $("post-body").hidden = $("markdown-help").hidden = preview;
  $("post-preview").hidden = !preview;
  $("post-write").setAttribute("aria-pressed", String(!preview));
  $("post-show-preview").setAttribute("aria-pressed", String(preview));
  if (!preview) $("post-preview").replaceChildren();
}

$("post-write").onclick = () => postMode(false);
$("post-show-preview").onclick = async () => {
  const about = $("post-body").value;
  if (!about.trim()) return message("미리 볼 본문을 입력해 주세요.", "error");
  const current = ++previewRequest;
  try {
    const result = await api("owner/preview", { about });
    if (current !== previewRequest || saving) return;
    const title = document.createElement("h2");
    title.textContent = $("post-title").value;
    $("post-preview").innerHTML = result.html;
    $("post-preview").prepend(title);
    message("");
    postMode(true);
  } catch (err) {
    if (current === previewRequest) message(err.message, "error");
  }
};
$("post-body").oninput = () => { previewRequest++; };
$("post-title").oninput = () => {
  const title = $("post-preview").querySelector("h2");
  if (title) title.textContent = $("post-title").value;
};
$("post-cancel").onclick = () => { location.hash = "posts"; };
$("post-form").onsubmit = (event) => {
  event.preventDefault();
  if (saving || !postEditor) return;
  const draft = event.submitter !== $("publish-post");
  const { item } = postEditor;
  const title = $("post-title").value.trim();
  const body = $("post-body").value;
  const tags = [...new Set($("post-tags").value.split(",").map((tag) => tag.trim()).filter(Boolean))];
  const image = $("post-image").value.trim();
  const custom = $("category-custom").selected;
  const category = custom ? $("category-name").value.trim() : $("post-category").value;
  if (!title || !body.trim()) return message("제목과 본문을 입력해 주세요.", "error");
  if (custom && !category) {
    $("category-name").focus();
    return message("새 카테고리 이름을 입력해 주세요.", "error");
  }
  if (tags.length > 20 || tags.some((tag) => [...tag].length > 40)) {
    return message("태그는 20개까지, 한 태그는 40자까지 입력할 수 있어요.", "error");
  }
  if (image && !image.startsWith("/images/") && !(/^https:\/\//i.test(image) && URL.canParse(image))) {
    return message("표지 이미지 주소는 https:// 또는 /images/로 시작해야 해요.", "error");
  }
  if (draft && item && !item.draft && !confirm("임시 저장하면 이 글이 비공개로 바뀌어요. 계속할까요?")) return;
  save("post", {
    ...(item && { id: item.id }),
    title, body, tags, image, draft,
    description: $("post-description").value.trim(), category,
    published: $("post-published").value, pinned: $("post-pinned").checked,
  });
};

$("signout").onclick = async () => {
  if (unsavedPost() && !confirm("작성 중인 글을 버리고 로그아웃할까요?")) return;
  try { await api("logout", {}); postEditor = undefined; location.replace("/"); }
  catch (err) { message(err.message, "error"); }
};

window.addEventListener("hashchange", showPanel);
window.addEventListener("pageshow", (event) => { if (event.persisted) location.reload(); });
window.addEventListener("beforeunload", (event) => {
  if (state && (saving || unsavedPost() || avatar !== undefined || $("name").value !== state.profile.name ||
    JSON.stringify(profileLinks()) !== JSON.stringify(state.profile.links ?? []) ||
    $("bio").value !== state.profile.bio || $("content").value !== state.about.replaceAll("\r\n", "\n"))) {
    event.preventDefault();
    event.returnValue = true;
  }
});

try {
  state = await api("owner/state");
  resetProfile();
  resetAbout();
  renderList(false);
  renderList(true);
  showPanel();
  $("panels").hidden = false;
} catch (err) { message(err.message, "error"); }
