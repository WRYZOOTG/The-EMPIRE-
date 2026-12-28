/* Community app. Every permission is enforced by the database (database.sql);
   the buttons here are only hidden or shown for convenience. */
(async function () {
"use strict";
const C = window.APP_CONFIG || {};
const root = document.getElementById("app");
document.title = C.APP_NAME || "Community";
document.getElementById("whatsapp").href = C.WHATSAPP_LINK;

/* ---------- small helpers (all member text goes in as text, never as HTML) ---------- */
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "class") n.className = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) n.append(kid);
  return n;
}
const show = (...kids) => root.replaceChildren(...kids.filter(Boolean));
let toastTimer;
function toast(message) {
  const t = document.getElementById("toast");
  t.textContent = message; t.className = "show";
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ""), 3500);
}
const WORDS = {
  name_taken: "That name is already taken.", not_allowed: "You are not allowed to do that.", protected: "Super Admin accounts are protected.",
  not_verified: "Verify your email or phone first.", already_registered: "You already have a profile.", "profiles_name_unique": "That name is already taken.",
  "Invalid login credentials": "Wrong email/phone or password.",
  already_removed: "That listing was already removed.", listings_download_url_check: "Use a Google Drive or MediaFire link.", "User already registered": "That account already exists. Log in instead."
};
function words(error) {
  const m = (error && error.message) || String(error);
  const key = Object.keys(WORDS).find(k => m.includes(k));
  return key ? WORDS[key] : m;
}
function need(result) { if (result.error) throw result.error; return result.data; }
async function attempt(fn) { try { return await fn(); } catch (e) { console.error(e); toast(words(e)); } }
const when = d => new Date(d).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const isVip = p => p.role === "admin" || p.role === "super_admin";
const badge = p => [isVip(p) ? el("span", { class: "vipbadge" }, p.role === "super_admin" ? "♛ SUPER ADMIN" : "★ VIP ADMIN") : null,
  p.verified ? el("span", { class: "verified" }, "✓ Verified Creator") : null];

if (!window.supabase || !/^https?:\/\//.test(C.SUPABASE_URL || "") || /PASTE/.test(C.SUPABASE_KEY || "PASTE")) {
  show(el("div", { class: "auth" }, el("h1", {}, C.APP_NAME || "Community"),
    el("p", {}, !window.supabase ? "Could not load. Check your internet connection and reload."
      : "Almost ready. Open config.js and paste your Supabase Project URL and publishable key (see the setup guide).")));
  return;
}
const openedForReset = /type=recovery/.test(location.hash);
/* The login is kept in localStorage, so closing the tab or the browser does not log you out.
   The library renews it quietly in the background. */
const STORE_KEY = "sb-" + new URL(C.SUPABASE_URL).hostname.split(".")[0] + "-auth-token";   // the library's usual name
let storageWorks = true;
try { localStorage.setItem("t", "1"); localStorage.removeItem("t"); } catch (e) { storageWorks = false; }
const stored = () => { try { return !!localStorage.getItem(STORE_KEY); } catch (e) { return false; } };
const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY,
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: STORE_KEY } });
let wantedPage = "", retry = null;
const HERE = location.origin + location.pathname;
const POST_FIELDS = "*, who:profiles(id,name,job,avatar_path,role,verified)";
let me = null, channel = null, turn = 0, unread = 0, chatWith = null, addBubble = null;

/* ---------- photos and videos (private storage, short-lived links) ---------- */
const links = new Map();
let waiting = [];
let saved = {};
try { saved = JSON.parse(localStorage.getItem("gallery.links") || "{}"); } catch (e) {}
function source(node, path, bucket) {
  if (bucket === "gallery") {                        // reuse the same link for a day, so phones do not download twice
    const old = saved[path];
    if (old && old.until > Date.now()) { node.src = old.url; return node; }
    galleryWaiting.push([node, path]);
    if (galleryWaiting.length === 1) setTimeout(signGallery, 0);
    return node;
  }
  const hit = links.get(path);
  if (hit && hit.until > Date.now()) { node.src = hit.url; return node; }
  waiting.push([node, path]);
  if (waiting.length === 1) setTimeout(async () => {
    const batch = waiting; waiting = [];
    const { data } = await sb.storage.from("media").createSignedUrls([...new Set(batch.map(b => b[1]))], 3600);
    (data || []).forEach(d => d.signedUrl && links.set(d.path, { url: d.signedUrl, until: Date.now() + 3300e3 }));
    batch.forEach(([n, p]) => links.has(p) && (n.src = links.get(p).url));
  }, 0);
  return node;
}
let galleryWaiting = [];
async function signGallery() {
  const batch = galleryWaiting; galleryWaiting = [];
  const { data } = await sb.storage.from("gallery").createSignedUrls([...new Set(batch.map(b => b[1]))], 90000);
  (data || []).forEach(d => d.signedUrl && (saved[d.path] = { url: d.signedUrl, until: Date.now() + 86400e3 }));
  batch.forEach(([n, p]) => saved[p] && (n.src = saved[p].url));
  for (const p in saved) if (saved[p].until < Date.now()) delete saved[p];
  try { localStorage.setItem("gallery.links", JSON.stringify(saved)); } catch (e) {}
}
function shrink(file, side) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return Promise.resolve(file);
  return createImageBitmap(file).then(bitmap => {
    const k = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const c = el("canvas", { width: Math.round(bitmap.width * k), height: Math.round(bitmap.height * k) });
    c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
    return new Promise(done => c.toBlob(done, "image/jpeg", 0.85));
  });
}
async function upload(file, side) {
  const body = await shrink(file, side);
  if (body.size > 50 * 1024 * 1024) throw new Error("That file is bigger than 50 MB.");
  const type = body.type || file.type;
  const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" })[type];
  if (!ext) throw new Error("Use a JPG, PNG, WEBP or GIF photo, or an MP4, WEBM or MOV video.");
  const id = crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2);
  const path = `${me.id}/${id}.${ext}`;
  need(await sb.storage.from("media").upload(path, body, { contentType: type }));
  return { path, type: type.startsWith("video") ? "video" : "image" };
}
const discard = paths => { const list = paths.filter(Boolean); return list.length ? sb.storage.from("media").remove(list) : null; };
function seconds(file) {
  return new Promise(done => {
    const v = document.createElement("video"), url = URL.createObjectURL(file);
    v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(url); done(v.duration); };
    v.onerror = () => { URL.revokeObjectURL(url); done(0); };
    v.src = url;
  });
}

/* ---------- shared pieces ---------- */
function avatar(p, extra) {
  const a = el("a", { class: "avatar " + (isVip(p) ? "vip " : "") + (extra || ""), href: "#/u/" + p.id, "aria-label": p.name },
    p.avatar_path ? source(el("img", { alt: "" }), p.avatar_path) : (p.name || "?").charAt(0).toUpperCase());
  return a;
}
const nameLink = p => el("span", {}, el("a", { class: "name", href: "#/u/" + p.id }, p.name), badge(p));
const personRow = (p, ...more) => el("div", { class: "person" + (isVip(p) ? " vip" : "") }, avatar(p),
  el("div", { class: "grow" }, nameLink(p), el("div", { class: "sub clip" }, p.job)), more);
const empty = text => el("p", { class: "empty" }, text);
const manages = p => p.id === me.id || me.role === "super_admin" || (me.role === "admin" && p.role === "member");

function dialog(title, ...content) {
  const d = el("dialog", {}, el("div", { class: "who" }, el("h2", { class: "grow" }, title),
    el("button", { class: "icon", type: "button", "aria-label": "Close", onclick: () => d.close() }, "✕")), content);
  d.addEventListener("close", () => d.remove());
  document.body.append(d); d.showModal();
  return d;
}
function form(submitText, onSubmit, ...fields) {
  const error = el("p", { class: "error" }), button = el("button", { class: "btn gold", type: "submit" }, submitText);
  return el("form", { onsubmit: async e => {
    e.preventDefault(); error.textContent = ""; button.disabled = true;
    try { await onSubmit(e.target); } catch (x) { console.error(x); error.textContent = words(x); }
    button.disabled = false;
  } }, fields, error, button);
}
const field = (label, attrs, tag) => el("label", {}, label, el(tag || "input", attrs));

function postCard(post, after) {
  const who = post.who;
  const media = !post.media_path ? null : post.media_type === "image"
    ? source(el("img", { class: "media", alt: post.title || "Photo", loading: "lazy" }), post.media_path)
    : source(el("video", { class: "media" + (post.kind === "short" ? " tall" : ""), controls: true, playsinline: true, preload: "metadata" }), post.media_path);
  const card = el("article", { class: "card" },
    el("div", { class: "who" }, avatar(who), el("div", { class: "grow" }, nameLink(who),
      el("div", { class: "sub" }, `${who.job} · ${when(post.created_at)}${post.edited_at ? " · edited" : ""}`))),
    post.title ? el("h2", {}, post.title) : null,
    post.body ? el("p", { class: "text" }, post.body) : null,
    media,
    manages(who) ? el("div", { class: "actions" },
      el("button", { class: "btn small", onclick: () => editPost(post, after) }, "Edit"),
      el("button", { class: "btn small red", onclick: () => removePost(post, card, after) }, "Delete")) : null);
  return card;
}
function editPost(post, after) {
  const d = dialog("Edit post", form("Save", async f => {
    const rows = need(await sb.from("posts").update({ title: f.title.value.trim(), body: f.body.value.trim() }).eq("id", post.id).select());
    if (!rows.length) throw new Error("not_allowed");
    d.close(); (after || route)();
  }, field("Title", { name: "title", maxlength: 100, value: post.title }), el("label", {}, "Text", el("textarea", { name: "body", maxlength: 2000 }, post.body))));
}
function removePost(post, card, after) {
  if (!confirm("Delete this for everyone?")) return;
  attempt(async () => {
    const rows = need(await sb.from("posts").delete().eq("id", post.id).select());
    if (!rows.length) throw new Error("not_allowed");
    await discard([post.media_path]);
    card.remove(); toast("Deleted"); if (after) after();
  });
}
function createPost() {
  const kind = el("select", { name: "kind" }, el("option", { value: "post" }, "Post (text, photo optional)"),
    el("option", { value: "short" }, "Short (video up to 60 seconds)"), el("option", { value: "video" }, "Video"));
  const file = el("input", { type: "file", name: "file", accept: "image/*" });
  kind.onchange = () => { file.accept = kind.value === "post" ? "image/*" : "video/mp4,video/webm,video/quicktime"; file.value = ""; };
  const d = dialog("Create", form("Publish", async () => {
    const f = file.files[0], k = kind.value;
    const title = d.querySelector("[name=title]").value.trim(), body = d.querySelector("[name=body]").value.trim();
    if (k !== "post" && !f) throw new Error("Choose a video first.");
    if (k === "post" && !body && !f) throw new Error("Write something or add a photo.");
    if (k === "post" && f && !f.type.startsWith("image/")) throw new Error("A post can only carry a photo. Choose Short or Video.");
    if (k !== "post" && !f.type.startsWith("video/")) throw new Error("That is not a video.");
    if (k === "short" && await seconds(f) > 61) throw new Error("A Short can be 60 seconds at most. Post it as a Video.");
    const media = f ? await upload(f, 1600) : null;
    const result = await sb.from("posts").insert({ author: me.id, kind: k, title, body, media_path: media && media.path, media_type: media && media.type });
    if (result.error) { await discard([media && media.path]); throw result.error; }
    d.close(); toast("Published");
    const target = k === "video" ? "#/videos" : "#/home";
    if (location.hash === target) route(); else location.hash = target;
  }, el("label", {}, "Type", kind), field("Title (optional)", { name: "title", maxlength: 100 }),
    el("label", {}, "Text", el("textarea", { name: "body", maxlength: 2000 })), el("label", {}, "Photo or video (up to 50 MB)", file)));
}

function editProfile(p, after) {
  const mine = p.id === me.id;
  const d = dialog(mine ? "Edit profile" : "Moderate " + p.name, form("Save", async f => {
    const change = { name: f.name.value.trim(), job: f.job.value.trim(), bio: f.bio.value.trim() };
    const old = [], added = [];
    try {
      for (const [input, column, side] of [["avatar", "avatar_path", 512], ["banner", "banner_path", 1600]]) {
        const chosen = f[input] && f[input].files[0], drop = f["drop_" + input] && f["drop_" + input].checked;
        if (chosen) { if (!chosen.type.startsWith("image/")) throw new Error("Choose a photo."); change[column] = (await upload(chosen, side)).path; added.push(change[column]); }
        else if (drop) change[column] = null;
        if (chosen || drop) old.push(p[column]);
      }
      const rows = need(await sb.from("profiles").update(change).eq("id", p.id).select());
      if (!rows.length) throw new Error("not_allowed");
      if (mine) Object.assign(me, rows[0]);
    } catch (e) { await discard(added); throw e; }
    await discard(old);
    d.close(); toast("Saved"); (after || route)();
  },
    field("Name", { name: "name", required: true, minlength: 2, maxlength: 40, value: p.name }),
    field("Job", { name: "job", required: true, maxlength: 60, value: p.job }),
    el("label", {}, "Short description", el("textarea", { name: "bio", required: true, maxlength: 160 }, p.bio)),
    mine ? [field("Profile picture", { type: "file", name: "avatar", accept: "image/*" }), field("Banner", { type: "file", name: "banner", accept: "image/*" })] : null,
    p.avatar_path ? el("label", { class: "row" }, el("input", { type: "checkbox", name: "drop_avatar" }), "Remove profile picture") : null,
    p.banner_path ? el("label", { class: "row" }, el("input", { type: "checkbox", name: "drop_banner" }), "Remove banner") : null));
}

/* ---------- sign up and log in ---------- */
function phoneNumber(text) {
  let n = text.replace(/[\s\-().]/g, "");
  const cc = C.COUNTRY_CODE || "+94";
  if (n.startsWith("00")) n = "+" + n.slice(2);
  else if (n.startsWith("0")) n = cc + n.slice(1);
  else if (!n.startsWith("+")) n = "+" + n;
  if (!/^\+[1-9]\d{8,14}$/.test(n)) throw new Error("Enter a valid phone number, for example 076 123 4567.");
  return n;
}
function authScreen(mode = "login", method = "email") {
  const signup = mode === "signup", byPhone = method === "phone";
  const toggle = (value, current, label, go) => el("button", { type: "button", "aria-pressed": String(value === current), onclick: go }, label);
  show(el("div", { class: "auth" }, el("h1", {}, C.APP_NAME),
    storageWorks ? null : el("p", { class: "warn" }, "This browser is blocking storage, so you will be logged out when you close it. Open the site in Chrome, not in a private tab."),
    el("div", { class: "seg" }, toggle("login", mode, "Log in", () => authScreen("login", method)), toggle("signup", mode, "Sign up", () => authScreen("signup", method))),
    C.PHONE_LOGIN ? el("div", { class: "seg" }, toggle("email", method, "Email", () => authScreen(mode, "email")), toggle("phone", method, "Phone", () => authScreen(mode, "phone"))) : null,
    form(signup ? "Create account" : "Log in", async f => {
      const password = f.password.value;
      const id = byPhone ? { phone: phoneNumber(f.phone.value) } : { email: f.email.value.trim().toLowerCase() };
      if (signup) {
        const data = { name: f.name.value.trim().replace(/\s+/g, " "), job: f.job.value.trim(), bio: f.bio.value.trim() };
        if (data.name.length < 2 || !data.job || !data.bio) throw new Error("Fill in your name, job and description.");
        if (!need(await sb.rpc("name_available", { p_name: data.name }))) throw new Error("name_taken");
        const made = need(await sb.auth.signUp({ ...id, password, options: { data, ...(byPhone ? {} : { emailRedirectTo: HERE }) } }));
        if (made.session) return boot();
        if (made.user && made.user.identities && !made.user.identities.length) throw new Error("User already registered");
        return byPhone ? codeScreen(id.phone) : emailScreen(id.email);
      }
      const result = await sb.auth.signInWithPassword({ ...id, password });
      if (result.error && /not confirmed/i.test(result.error.message)) {
        if (byPhone) { need(await sb.auth.resend({ type: "sms", phone: id.phone })); return codeScreen(id.phone); }
        return emailScreen(id.email);
      }
      need(result);
      return boot();
    },
      signup ? [field("Name", { name: "name", required: true, minlength: 2, maxlength: 40, autocomplete: "name" }),
        field("Job", { name: "job", required: true, maxlength: 60 }),
        el("label", {}, "Short description", el("textarea", { name: "bio", required: true, maxlength: 160 }))] : null,
      byPhone ? field("Phone number", { name: "phone", type: "tel", required: true, autocomplete: "tel" })
        : field("Email", { name: "email", type: "email", required: true, autocomplete: "email" }),
      field("Password" + (signup ? " (8 or more characters)" : ""), { name: "password", type: "password", required: true, minlength: signup ? 8 : 1, autocomplete: signup ? "new-password" : "current-password" })),
    !signup ? el("button", { class: "link", type: "button", onclick: () => forgotScreen(method) }, "Forgot password?") : null,
    el("p", { class: "note" }, "This is a members' community. Super Admins can see and remove posts and private messages to keep it safe.")));
}
function plainScreen(title, ...content) {
  show(el("div", { class: "auth" }, el("h1", {}, title), content, el("button", { class: "link", type: "button", onclick: () => authScreen() }, "Back to log in")));
}
function emailScreen(email) {
  plainScreen("Check your email", el("p", {}, `We sent a confirmation link to ${email}. Open it, then log in. Look in Spam too.`),
    el("button", { class: "btn", onclick: () => attempt(async () => { need(await sb.auth.resend({ type: "signup", email, options: { emailRedirectTo: HERE } })); toast("Sent again"); }) }, "Send again"));
}
function codeScreen(phone, after) {
  plainScreen("Enter the code", el("p", {}, `We sent a 6-digit code by SMS to ${phone}.`),
    form("Verify", async f => {
      need(await sb.auth.verifyOtp({ phone, token: f.code.value.trim(), type: "sms" }));
      return after ? after() : boot();
    }, field("6-digit code", { name: "code", inputmode: "numeric", pattern: "[0-9]{6}", maxlength: 6, required: true, autocomplete: "one-time-code" })),
    after ? null : el("button", { class: "btn", onclick: () => attempt(async () => { need(await sb.auth.resend({ type: "sms", phone })); toast("Sent again"); }) }, "Send again"));
}
function forgotScreen(method) {
  const byPhone = method === "phone";
  plainScreen("Reset password", form(byPhone ? "Send code" : "Send link", async f => {
    if (byPhone) {
      const phone = phoneNumber(f.phone.value);
      need(await sb.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } }));
      return codeScreen(phone, newPasswordScreen);
    }
    need(await sb.auth.resetPasswordForEmail(f.email.value.trim(), { redirectTo: HERE }));
    plainScreen("Check your email", el("p", {}, "If that account exists, a reset link is on its way."));
  }, byPhone ? field("Phone number", { name: "phone", type: "tel", required: true }) : field("Email", { name: "email", type: "email", required: true })));
}
function newPasswordScreen() {
  plainScreen("New password", form("Save password", async f => {
    need(await sb.auth.updateUser({ password: f.password.value }));
    toast("Password changed"); await boot();
  }, field("New password (8 or more characters)", { name: "password", type: "password", minlength: 8, required: true, autocomplete: "new-password" })));
}
async function logOut() {
  if (channel) { sb.removeChannel(channel); channel = null; }
  const { error } = await sb.auth.signOut({ scope: "local" });            // only this device
  if (error) { try { localStorage.removeItem(STORE_KEY); } catch (e) {} }
  me = null; wantedPage = ""; history.replaceState(null, "", HERE); authScreen();
}
function finishScreen(wanted, message) {
  const save = async v => {
    need(await sb.rpc("complete_profile", { p_name: v.name, p_job: v.job, p_bio: v.bio }));
    await boot();
  };
  show(el("div", { class: "auth" }, el("h1", {}, "Finish your profile"), message ? el("p", { class: "error" }, message) : null,
    form("Enter", f => save({ name: f.name.value.trim(), job: f.job.value.trim(), bio: f.bio.value.trim() }),
      field("Name", { name: "name", required: true, minlength: 2, maxlength: 40, value: wanted.name }),
      field("Job", { name: "job", required: true, maxlength: 60, value: wanted.job }),
      el("label", {}, "Short description", el("textarea", { name: "bio", required: true, maxlength: 160 }, wanted.bio || ""))),
    el("button", { class: "link", type: "button", onclick: logOut }, "Log out")));
}

/* A saved login that cannot be renewed right now (weak signal) is NOT a logout: wait and try again. */
function reconnectScreen() {
  const again = () => { clearTimeout(retry); window.removeEventListener("online", again); attempt(boot); };
  clearTimeout(retry); retry = setTimeout(again, 8000);
  window.addEventListener("online", again, { once: true });
  show(el("div", { class: "auth" }, el("h1", {}, "Reconnecting…"), el("p", {}, "You are still logged in. Waiting for the internet."),
    el("button", { class: "btn gold", onclick: again }, "Try now"),
    el("button", { class: "link", type: "button", onclick: () => { clearTimeout(retry); logOut(); } }, "Log out")));
}
async function boot() {
  clearTimeout(retry);
  let session = null;
  try { session = (await sb.auth.getSession()).data.session; } catch (e) { console.error(e); }
  if (!session) {
    if (stored()) return reconnectScreen();                 // the library deletes a login only when it is really over
    if (location.hash.startsWith("#/") && location.hash !== "#/login") wantedPage = location.hash;
    history.replaceState(null, "", "#/login");
    return authScreen();
  }
  const read = () => sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
  try { me = need(await read()); } catch (e) { console.error(e); return reconnectScreen(); }
  if (!me) {
    const wanted = session.user.user_metadata || {};
    if (wanted.name && wanted.job && wanted.bio) {
      const made = await sb.rpc("complete_profile", { p_name: wanted.name, p_job: wanted.job, p_bio: wanted.bio });
      if (made.error && !/already_registered/.test(made.error.message)) return finishScreen(wanted, words(made.error));
      me = need(await read());
    }
    if (!me) return finishScreen(wanted);
  }
  const suspended = me.status === "suspended" && new Date(me.suspended_until) > new Date();
  if (me.status === "banned" || suspended) {
    return show(el("div", { class: "auth" }, el("h1", {}, suspended ? "Account suspended" : "Account banned"),
      el("p", {}, suspended ? `You can come back after ${when(me.suspended_until)}.` : "An admin has blocked this account."),
      el("button", { class: "btn", onclick: logOut }, "Log out")));
  }
  shell();
}

/* ---------- the app frame ---------- */
function shell() {
  const item = (href, icon, text, extra) => el("a", { href, onclick: () => root.classList.remove("open") }, el("span", {}, icon), text, extra);
  const count = el("span", { class: "badge", id: "unread", hidden: true });
  show(
    el("header", { class: "top" },
      el("button", { class: "icon", "aria-label": "Menu", onclick: () => root.classList.toggle("open") }, "☰"),
      el("a", { class: "brand", href: "#/home" }, C.APP_NAME),
      el("form", { class: "search", role: "search", onsubmit: e => {
        e.preventDefault();
        const q = e.target.q.value.trim();
        if (q) location.hash = "#/search/" + encodeURIComponent(q);
      } }, el("input", { type: "search", name: "q", placeholder: "Search people and posts", "aria-label": "Search", maxlength: 60 })),
      el("button", { class: "btn gold small", onclick: createPost, "aria-label": "Create" }, "＋")),
    el("div", { class: "shade", onclick: () => root.classList.remove("open") }),
    el("nav", { class: "drawer" },
      item("#/home", "🏠", "Home"), item("#/videos", "🎬", "Videos"), item("#/gallery", "🚌", "Gallery"), item("#/messages", "💬", "Messages", count), item("#/profiles", "👥", "Profiles"),
      isVip(me) ? item("#/admin", "🛡️", "Admin Panel") : null,
      item("#/u/" + me.id, "🙂", "My profile"),
      el("button", { onclick: logOut }, el("span", {}, "↩"), "Log out")),
    el("main", { id: "view" }));
  if (channel) sb.removeChannel(channel);
  channel = sb.channel("dm").on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: "recipient=eq." + me.id }, payload => {
    const m = payload.new;
    if (chatWith === m.sender && addBubble) { addBubble(m); markRead(m.sender); }
    else { toast("New message"); countUnread(); }
  }).subscribe();
  countUnread();
  if (!location.hash.startsWith("#/") || location.hash === "#/login") history.replaceState(null, "", wantedPage || "#/home");
  wantedPage = "";
  route();
}
async function countUnread() {
  const { data } = await sb.rpc("inbox");
  unread = (data || []).reduce((n, t) => n + Number(t.unread), 0);
  const badgeNode = document.getElementById("unread");
  if (badgeNode) { badgeNode.hidden = !unread; badgeNode.textContent = unread; }
}
const markRead = from => sb.from("messages").update({ read_at: new Date().toISOString() }).eq("recipient", me.id).eq("sender", from).is("read_at", null).then(countUnread);

/* ---------- pages ---------- */
async function feed(box, kinds, layout) {
  const list = el("div", { class: layout || "people" }), more = el("button", { class: "btn", hidden: true }, "Show more");
  box.append(list, more);
  let from = 0;
  const load = () => attempt(async () => {
    const rows = need(await sb.from("posts").select(POST_FIELDS).in("kind", kinds).order("created_at", { ascending: false }).range(from, from + 9));
    from += rows.length;
    list.append(...rows.map(p => postCard(p)));
    if (!from) box.append(empty("Nothing here yet. Tap ＋ to share the first one."));
    more.hidden = rows.length < 10;
  });
  more.onclick = load;
  await load();
}
const gallery = window.makeGallery({ sb, el, need, attempt, toast, dialog, form, field, source, empty, route: () => route(), badge, isVip, me: () => me, appName: C.APP_NAME });
const pages = {
  gallery: (box, tab) => gallery.page(box, tab),
  async home(box) {
    box.append(el("div", { class: "card who" }, avatar(me), el("button", { class: "btn grow", onclick: createPost }, "Share something…")));
    await feed(box, ["post", "short"]);
  },
  async videos(box) {
    box.append(el("h2", {}, "Videos"));
    await feed(box, ["video"], "videos");
  },
  async profiles(box) {
    const all = need(await sb.from("profiles").select("id,name,job,avatar_path,role,status,verified").order("name").range(0, 999));
    const shown = all.filter(p => p.status !== "banned");
    box.append(el("h2", {}, "Profiles"), el("h3", {}, "♛ VIP: Admins"), el("div", { class: "people" }, shown.filter(isVip).map(p => personRow(p))),
      el("h3", {}, "Members"), shown.some(p => !isVip(p)) ? el("div", { class: "people" }, shown.filter(p => !isVip(p)).map(p => personRow(p))) : empty("No members yet."));
  },
  async u(box, id) {
    const p = need(await sb.from("profiles").select("*").eq("id", id).maybeSingle());
    if (!p) return void box.append(empty("That profile does not exist."));
    const grid = el("div", { class: "grid" }), tabs = el("div", { class: "tabs" });
    const posts = need(await sb.from("posts").select(POST_FIELDS).eq("author", id).order("created_at", { ascending: false }).range(0, 299));
    const tile = post => {
      const inside = !post.media_path ? el("span", {}, post.title || post.body)
        : post.media_type === "image" ? source(el("img", { alt: "", loading: "lazy" }), post.media_path)
        : source(el("video", { preload: "metadata", muted: true, playsinline: true }), post.media_path);
      return el("button", { class: "tile", "aria-label": post.title || post.kind, onclick: () => {
        const d = dialog("", postCard(post, () => { d.close(); route(); }));
      } }, inside, post.media_type === "video" ? el("b", {}, "▶") : null);
    };
    const choose = kind => {
      [...tabs.children].forEach(b => b.setAttribute("aria-pressed", String(b.dataset.kind === kind)));
      const mine = posts.filter(x => x.kind === kind);
      grid.replaceChildren(...mine.map(tile));
      grid.style.display = mine.length ? "" : "block";
      if (!mine.length) grid.append(empty("Nothing here yet."));
    };
    tabs.append(...[["post", "Posts"], ["short", "Shorts"], ["video", "Videos"]].map(([k, label]) =>
      el("button", { "data-kind": k, onclick: () => choose(k) }, label)));
    box.append(el("div", { class: "profile" + (isVip(p) ? " vip" : "") },
      el("div", { class: "banner" }, p.banner_path ? source(el("img", { alt: "" }), p.banner_path) : null),
      avatar(p, "big"), el("h2", {}, p.name, badge(p)), el("div", { class: "name" }, p.job), el("p", { class: "text" }, p.bio),
      el("div", { class: "actions" },
        p.id !== me.id ? el("a", { class: "btn gold", href: "#/messages/" + p.id }, "Message") : null,
        manages(p) ? el("button", { class: "btn", onclick: () => editProfile(p) }, p.id === me.id ? "Edit profile" : "Moderate") : null),
      tabs, grid));
    choose("post");
  },
  async messages(box, other) {
    if (!other) {
      const threads = need(await sb.rpc("inbox"));
      box.append(el("h2", {}, "Messages"), el("p", { class: "note" }, "To start a chat, open someone's profile and tap Message."),
        threads.length ? el("div", { class: "people" }, threads.map(t => el("a", { class: "person", href: "#/messages/" + t.partner },
          el("span", { class: "avatar" + (isVip(t) ? " vip" : "") }, t.avatar_path ? source(el("img", { alt: "" }), t.avatar_path) : t.name.charAt(0).toUpperCase()),
          el("div", { class: "grow" }, el("div", { class: "name" }, t.name, badge(t)), el("div", { class: "sub clip" }, (t.last_mine ? "You: " : "") + t.last_body)),
          Number(t.unread) ? el("span", { class: "badge" }, t.unread) : null))) : empty("No chats yet."));
      return;
    }
    const p = need(await sb.from("profiles").select("*").eq("id", other).maybeSingle());
    if (!p || other === me.id) return void box.append(empty("You cannot message this account."));
    const history_ = need(await sb.from("messages").select("*")
      .or(`and(sender.eq.${me.id},recipient.eq.${other}),and(sender.eq.${other},recipient.eq.${me.id})`)
      .order("created_at", { ascending: false }).range(0, 199)).reverse();
    if (!box.isConnected) return;                       // you already left this chat
    const chat = el("div", { class: "chat" }), seen = new Set();
    addBubble = m => {
      if (seen.has(m.id)) return;
      seen.add(m.id);
      chat.append(el("div", { class: "bubble" + (m.sender === me.id ? " mine" : "") }, m.body, el("time", {}, when(m.created_at))));
      window.scrollTo(0, document.body.scrollHeight);
    };
    const input = el("input", { name: "body", placeholder: "Message…", maxlength: 2000, autocomplete: "off", "aria-label": "Message" });
    box.append(personRow(p), el("p", { class: "note" }, "Super Admins can read and delete messages to keep the group safe."), chat,
      el("form", { class: "composer", onsubmit: e => {
        e.preventDefault();
        const body = input.value.trim();
        if (!body) return;
        input.value = "";
        attempt(async () => {
          const result = await sb.from("messages").insert({ sender: me.id, recipient: other, body }).select().single();
          if (result.error) { input.value = body; throw result.error; }
          addBubble(result.data);
        });
      } }, input, el("button", { class: "btn gold", type: "submit" }, "Send")));
    chatWith = other;
    history_.forEach(addBubble);
    markRead(other);
  },
  async search(box, q) {
    const [people, posts] = await Promise.all([
      sb.rpc("search_profiles", { q }).then(need),
      sb.rpc("search_posts", { q }).select(POST_FIELDS).then(need)]);
    box.append(el("h2", {}, `Results for “${q}”`));
    if (!people.length && !posts.length) return void box.append(empty("Nothing found."));
    if (people.length) box.append(el("h3", {}, "People"), el("div", { class: "people" }, people.map(p => personRow(p))));
    for (const [kind, label] of [["post", "Posts"], ["short", "Shorts"], ["video", "Videos"]]) {
      const found = posts.filter(x => x.kind === kind);
      if (found.length) box.append(el("h3", {}, label), ...found.map(x => postCard(x)));
    }
  },
  async admin(box, tab = "users") {
    if (!isVip(me)) return void box.append(empty("Admins only."));
    const boss = me.role === "super_admin";
    const tabs = [["users", "Users"], ["content", "Content"], ["reports", "Reports"]].concat(boss ? [["messages", "Messages"]] : []);
    box.append(el("h2", {}, "Admin Panel"), el("div", { class: "tabs" }, tabs.map(([k, label]) =>
      el("button", { "aria-pressed": String(k === tab), onclick: () => (location.hash = "#/admin/" + k) }, label))));
    if (tab === "content") return void await feed(box, ["post", "short", "video"]);
    if (tab === "messages" && boss) return void await adminMessages(box);
    if (tab === "reports") return void await gallery.queue(box);
    const users = need(await sb.rpc("admin_users"));
    const ticks = new Set(need(await sb.from("profiles").select("id,verified").range(0, 4999)).filter(p => p.verified).map(p => p.id));
    users.forEach(u => (u.verified = ticks.has(u.id)));
    const list = el("div", { class: "people" });
    const call = (name, args, done) => attempt(async () => { need(await sb.rpc(name, args)); toast(done); route(); });
    const row = u => {
      const locked = u.role === "super_admin" || u.id === me.id || (u.role === "admin" && !boss);
      const act = (label, run, red) => el("button", { class: "btn small" + (red ? " red" : ""), onclick: run }, label);
      return el("div", { class: "card", "data-user": u.name },
        el("div", { class: "who" }, avatar(u), el("div", { class: "grow" }, nameLink(u), el("div", { class: "sub" }, u.job),
          el("div", { class: "sub" }, [u.status.toUpperCase(), u.status === "suspended" ? "until " + when(u.suspended_until) : null, u.email, u.phone && "+" + u.phone].filter(Boolean).join(" · ")))),
        el("div", { class: "actions" },
          manages(u) ? act("Edit profile", () => editProfile(u)) : null,
          act(u.verified ? "Remove verified" : "Verify creator", () => call("admin_set_verified", { target: u.id, value: !u.verified }, u.verified ? "Badge removed" : "Verified")),
          locked ? el("span", { class: "sub" }, u.role === "super_admin" ? "Protected account" : "") : [
            u.status === "active" ? [
              act("Suspend", () => {
                const days = Number(prompt(`Suspend ${u.name} for how many days?`, "7"));
                if (days > 0) call("admin_set_status", { target: u.id, new_status: "suspended", until: new Date(Date.now() + days * 864e5).toISOString() }, "Suspended");
              }),
              act("Ban", () => confirm(`Ban ${u.name}?`) && call("admin_set_status", { target: u.id, new_status: "banned" }, "Banned"), true)
            ] : act("Unblock", () => call("admin_set_status", { target: u.id, new_status: "active" }, "Unblocked")),
            boss ? [
              u.role === "member" ? act("Make admin", () => confirm(`Make ${u.name} an Admin?`) && call("admin_set_role", { target: u.id, new_role: "admin" }, "Promoted"))
                : act("Remove admin", () => call("admin_set_role", { target: u.id, new_role: "member" }, "Admin removed")),
              act("Delete account", () => deleteAccount(u), true)
            ] : null
          ]));
    };
    const filter = el("input", { type: "search", placeholder: "Find a user", "aria-label": "Find a user", oninput: () => {
      const q = filter.value.toLowerCase();
      list.replaceChildren(...users.filter(u => `${u.name} ${u.email || ""} ${u.phone || ""}`.toLowerCase().includes(q)).map(row));
    } });
    list.append(...users.map(row));
    box.append(filter, list);
  }
};
function deleteAccount(u) {
  if (prompt(`This removes ${u.name}, their posts, files and messages for ever. Type DELETE to confirm.`) !== "DELETE") return;
  attempt(async () => {
    need(await sb.rpc("admin_set_status", { target: u.id, new_status: "banned" }));      // stops new uploads meanwhile
    for (const bucket of ["media", "gallery"]) for (;;) {                                 // files must go before the account
      const files = need(await sb.storage.from(bucket).list(u.id, { limit: 100 }));
      if (!files.length) break;
      const removed = need(await sb.storage.from(bucket).remove(files.map(f => `${u.id}/${f.name}`)));
      if (!removed.length) throw new Error("Could not remove this member's files.");
    }
    need(await sb.rpc("admin_delete_user", { target: u.id }));
    toast("Account deleted"); route();
  });
}
async function adminMessages(box) {
  const threads = need(await sb.rpc("admin_threads"));
  if (!threads.length) return void box.append(empty("No messages yet."));
  const open = t => attempt(async () => {
    const rows = need(await sb.from("messages").select("*")
      .or(`and(sender.eq.${t.a},recipient.eq.${t.b}),and(sender.eq.${t.b},recipient.eq.${t.a})`)
      .order("created_at", { ascending: false }).range(0, 499)).reverse();
    const d = dialog(`${t.a_name} ↔ ${t.b_name}`, el("div", { class: "people" }, rows.map(m => {
      const line = el("div", { class: "card" }, el("div", { class: "who" }, el("div", { class: "grow" },
        el("div", { class: "sub" }, `${m.sender === t.a ? t.a_name : t.b_name} · ${when(m.created_at)}`), el("p", { class: "text" }, m.body)),
        el("button", { class: "btn small red", onclick: () => attempt(async () => {
          const gone = need(await sb.from("messages").delete().eq("id", m.id).select());
          if (!gone.length) throw new Error("not_allowed");
          line.remove();
        }) }, "Delete")));
      return line;
    })));
    d.addEventListener("close", route);
  });
  box.append(el("div", { class: "people" }, threads.map(t => el("button", { class: "person", onclick: () => open(t) },
    el("div", { class: "grow" }, el("div", { class: "name" }, `${t.a_name} ↔ ${t.b_name}`), el("div", { class: "sub clip" }, t.last_body),
      el("div", { class: "sub" }, `${t.total} messages · ${when(t.last_at)}`))))));
}

async function route() {
  const view = document.getElementById("view");
  if (!view || !me) return;
  const [, page = "home", arg] = location.hash.split("/");
  const mine = ++turn;
  chatWith = null; addBubble = null;
  root.classList.remove("open");
  document.body.classList.toggle("chatting", page === "messages" && !!arg);
  document.querySelectorAll("dialog").forEach(d => d.remove());
  root.querySelectorAll(".drawer a").forEach(a => a.setAttribute("aria-current", a.getAttribute("href") === "#/" + page ? "page" : "false"));
  const box = el("div", { class: "page", style: "display:flex;flex-direction:column;gap:14px" });
  view.replaceChildren(el("p", { class: "loading" }, "Loading…"));
  window.scrollTo(0, 0);
  await attempt(async () => {
    // check my own standing on every page, so a ban or a new role applies at once
    const fresh = need(await sb.from("profiles").select("*").eq("id", me.id).maybeSingle());
    if (!fresh || fresh.status !== me.status || fresh.role !== me.role) return void await boot();
    me = fresh;
    const render = pages[page] || pages.home;
    const argument = arg === undefined ? undefined : decodeURIComponent(arg);
    view.replaceChildren(box);
    if (mine === turn) await render(box, argument);
  });
}
window.addEventListener("hashchange", route);
sb.auth.onAuthStateChange(event => {
  if (event === "PASSWORD_RECOVERY") setTimeout(newPasswordScreen, 0);
  if (event === "SIGNED_OUT" && me) setTimeout(() => { me = null; authScreen(); }, 0);
});

await attempt(async () => {
  const fromLink = location.hash.match(/error_description=([^&]+)/);
  if (fromLink) toast(decodeURIComponent(fromLink[1].replace(/\+/g, " ")));
  await sb.auth.getSession();                      // lets the email link sign in first
  if (fromLink || location.hash.includes("access_token")) history.replaceState(null, "", HERE);
  if (openedForReset) return newPasswordScreen();
  await boot();
});
if (document.getElementById("boot")) show(el("div", { class: "auth" }, el("p", {}, "Could not connect. Check your internet and the values in config.js."),
  el("button", { class: "btn", onclick: () => location.reload() }, "Try again")));
})();
