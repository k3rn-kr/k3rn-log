function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(label, className, action) {
  const control = element("button", className, label);
  control.type = "button";
  control.addEventListener("click", action);
  return control;
}

function icon(path) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", "0 0 24 24");
  const shape = document.createElementNS(namespace, "path");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}

async function api(path, body) {
  const response = await fetch("/api/" + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    ...(body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  }).catch(() => {
    throw new Error("서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.");
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const error = new Error(data?.error || "요청을 처리하지 못했어요. 다시 시도해 주세요.");
    error.status = response.status;
    throw error;
  }
  return data;
}

let user;
let sessionRevision = 0;
let comments;
const account = button("", "community-account m3-state-layer", () => openAccount());
account.id = "community-account";
account.dataset.pagefindIgnore = "";
account.setAttribute("aria-haspopup", "dialog");
const accountName = element("span");
account.append(icon("M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 20v-1c0-3 4-5 8-5s8 2 8 5v1Z"), accountName);

const dialog = element("dialog", "community-dialog");
dialog.dataset.pagefindIgnore = "";
dialog.setAttribute("aria-labelledby", "community-title");
dialog.addEventListener("close", () => {
  if (!dialog.open) dialog.replaceChildren();
});
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});
document.body.append(dialog);

function updateAccount(nextUser) {
  sessionRevision++;
  const changed = user?.id !== nextUser?.id;
  user = nextUser;
  accountName.textContent = user?.username || "로그인";
  account.title = user ? user.username + " 계정" : "로그인";
  account.setAttribute("aria-label", account.title);
  account.classList.toggle("community-account--signed-in", !!user);
  comments?.refresh(changed);
}

async function checkAccount() {
  const revision = ++sessionRevision;
  try {
    const data = await api("me");
    if (revision !== sessionRevision) return;
    if (user?.id !== data.user?.id && dialog.open) dialog.close();
    updateAccount(data.user);
  } catch {
    // A failed account check must not prevent reading public posts or comments.
    if (revision === sessionRevision) updateAccount(null);
  }
}

function credential(label, name, type, autocomplete, maxLength, hint) {
  const field = element("label", "community-field");
  const input = element("input");
  Object.assign(input, { name, type, autocomplete, required: true, maxLength, spellcheck: false });
  input.autocapitalize = "none";
  field.append(element("span", "", label), input);
  if (hint) {
    const help = element("small", "", hint);
    help.id = "community-" + name + "-hint";
    input.setAttribute("aria-describedby", help.id);
    field.append(help);
  }
  return { field, input };
}

function openAccount(register = false, fromComments = false) {
  const title = element("h2", "", user ? "내 계정" : register ? "회원가입" : "로그인");
  title.id = "community-title";
  const close = button("", "community-close", () => dialog.close());
  close.setAttribute("aria-label", "닫기");
  close.append(icon("M6 6l12 12M18 6 6 18"));
  const header = element("div", "community-row");
  header.append(title, close);
  const panel = element("div", "community-panel");
  const form = element("form", "community-credentials");
  const message = element("p", "community-error");
  message.setAttribute("role", "alert");
  const submit = element("button", "community-action", user ? "로그아웃" : title.textContent);
  submit.type = "submit";
  let username, password;
  if (user) {
    form.append(element("strong", "community-user", user.username));
    if (user.role === "admin") {
      const manage = element("a", "community-manage", "관리 화면");
      manage.href = "/manage/";
      manage.dataset.noSwup = "";
      form.append(manage);
    }
    submit.classList.add("community-secondary");
  } else {
    username = credential("아이디", "username", "text", "username", 20,
      register ? "한글, 영문, 숫자, 밑줄(_) 2~20자" : "");
    password = credential("비밀번호", "password", "password",
      register ? "new-password" : "current-password", 256, register ? "10~128자" : "");
    password.input.addEventListener("input", () => {
      const length = [...password.input.value].length;
      password.input.setCustomValidity(length > 128 || (register && length < 10)
        ? (register ? "비밀번호를 10~128자로 입력해 주세요." : "비밀번호는 최대 128자예요.") : "");
    });
    if (register) {
      username.input.pattern = "[가-힣A-Za-z0-9_]{2,20}";
      username.input.title = "한글, 영문, 숫자, 밑줄(_)로 2~20자를 입력해 주세요.";
      password.input.minLength = 10;
    }
    form.append(username.field, password.field);
  }
  form.append(message, submit);
  panel.append(header, form);
  if (!user) {
    const alternative = element("div", "community-alternative",
      register ? "이미 계정이 있나요?" : "처음 방문했나요?");
    alternative.append(button(register ? "로그인" : "회원가입", "community-link",
      () => openAccount(!register, fromComments)));
    panel.append(alternative);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const logout = !!user;
    const body = logout ? {} : { username: username.input.value.trim(), password: password.input.value };
    const endpoint = logout ? "logout" : register ? "register" : "login";
    message.textContent = "";
    const controls = panel.querySelectorAll("input, button");
    controls.forEach(control => { control.disabled = true; });
    try {
      const data = await api(endpoint, body);
      updateAccount(logout ? null : data.user);
      if (panel.isConnected) {
        dialog.close();
        if (fromComments) comments?.focus();
      }
    } catch (error) {
      message.textContent = error.message;
      controls.forEach(control => { control.disabled = false; });
      if (password) password.input.select();
    }
  });

  dialog.replaceChildren(panel);
  if (!dialog.open) dialog.showModal();
  (username?.input || close).focus();
}

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "long", timeStyle: "short",
});

function mountComments(postCard) {
  const post = location.pathname;
  const root = element("section", "community-comments");
  root.id = "comments";
  root.dataset.commentSection = "";
  root.dataset.pagefindIgnore = "";
  root.setAttribute("aria-labelledby", "community-comments-title");
  const heading = element("h2", "", "댓글");
  heading.id = "community-comments-title";
  heading.tabIndex = -1;
  const count = element("span");
  heading.append(count);
  const composer = element("div");
  const status = element("p", "community-status", "댓글을 불러오는 중…");
  status.setAttribute("role", "status");
  const list = element("ol", "community-list");
  root.append(heading, composer, status, list);
  postCard.parentElement.after(root);

  const form = element("form", "community-compose");
  const field = element("textarea");
  field.placeholder = "댓글을 남겨 주세요.";
  field.setAttribute("aria-label", "댓글 내용");
  field.maxLength = 3000;
  field.required = true;
  field.rows = 3;
  const actions = element("div", "community-row");
  const name = element("span", "community-user");
  const counter = element("span", "community-counter");
  const submit = element("button", "community-action", "댓글 등록");
  submit.type = "submit";
  function syncInput() {
    const length = [...field.value].length;
    counter.textContent = length + " / 1500";
    counter.classList.toggle("community-error", length > 1500);
    field.setCustomValidity(length > 1500 ? "댓글을 1500자 이내로 줄여 주세요." : "");
    submit.disabled = field.readOnly || !field.value.trim();
  }
  field.addEventListener("input", syncInput);
  actions.append(name, counter, submit);
  form.append(field, actions);
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (field.value.trim()) request({ post, text: field.value.trim() });
  });

  function renderComment(comment) {
    const item = element("li");
    const line = element("div", "community-row community-byline");
    line.append(element("strong", "community-user", comment.username));
    if (comment.role === "admin") line.append(element("span", "community-role", "관리자"));
    const time = element("time", "", dateFormat.format(new Date(comment.createdAt)));
    time.dateTime = comment.createdAt;
    line.append(time);
    if (user && comment.canDelete) {
      const remove = button("삭제", "community-delete", () => {
        if (confirm("이 댓글을 삭제할까요? 삭제한 댓글은 복구할 수 없어요.")) {
          request({ post, id: comment.id });
        }
      });
      remove.setAttribute("aria-label", comment.username + "님의 댓글 삭제");
      line.append(remove);
    }
    item.append(line, element("p", "community-text", comment.text));
    return item;
  }

  // Each page owns its requests. An old response must not replace newer comments.
  let revision = 0;
  async function request(body) {
    const serial = ++revision;
    const deleting = body && "id" in body;
    const endpoint = !body ? "comments?post=" + encodeURIComponent(post)
      : deleting ? "comments/delete" : "comments";
    root.setAttribute("aria-busy", "true");
    field.readOnly = true;
    submit.disabled = true;
    list.querySelectorAll("button").forEach(control => { control.disabled = true; });
    status.classList.remove("community-error");
    status.textContent = !body ? "댓글을 불러오는 중…" : deleting ? "삭제 중…" : "등록 중…";
    try {
      const data = await api(endpoint, body);
      if (serial !== revision || !root.isConnected) return;
      list.replaceChildren(...data.comments.map(renderComment));
      count.textContent = data.comments.length >= 100 ? "최근 100개" : data.comments.length;
      if (body && !deleting) field.value = "";
      status.textContent = !body ? "" : deleting ? "댓글을 삭제했어요." : "댓글을 등록했어요.";
      if (!data.comments.length) status.textContent = "아직 댓글이 없어요.";
      if (deleting) heading.focus({ preventScroll: true });
    } catch (error) {
      if (serial !== revision || !root.isConnected) return;
      if (error.status === 401 && user) {
        updateAccount(null);
        return;
      }
      status.classList.add("community-error");
      status.textContent = error.message;
      if (!body) status.append(button("다시 시도", "community-link", () => request()));
    } finally {
      if (serial === revision) {
        root.removeAttribute("aria-busy");
        field.readOnly = false;
        syncInput();
        list.querySelectorAll("button").forEach(control => { control.disabled = false; });
      }
    }
  }

  function refresh(changed) {
    if (changed) field.value = "";
    if (user) {
      name.textContent = user.username;
      composer.replaceChildren(form);
      syncInput();
    } else {
      const guest = element("div", "community-guest");
      guest.append(
        element("span", "", "로그인하면 댓글을 남길 수 있어요."),
        button("로그인", "community-action", () => openAccount(false, true)),
        button("회원가입", "community-link", () => openAccount(true, true)),
      );
      composer.replaceChildren(guest);
    }
    request();
  }
  return { root, refresh, focus: () => field.focus() };
}

function mount() {
  if (!account.isConnected) document.querySelector("#navbar > div")?.append(account);
  const card = document.querySelector('#swup-container[data-current-page="post"] .post-card');
  if (comments?.root.isConnected) return;
  comments = card ? mountComments(card) : null;
  if (user !== undefined) comments?.refresh();
}

// Shirone keeps the app bar while replacing the article with Swup.
document.addEventListener("swup:visit:start", () => dialog.close());
document.addEventListener("swup:content:replace", mount);
document.addEventListener("swup:page:view", mount);
window.addEventListener("pageshow", event => {
  if (event.persisted) checkAccount();
});
accountName.textContent = "로그인";
account.setAttribute("aria-label", "로그인");
mount();
checkAccount();
