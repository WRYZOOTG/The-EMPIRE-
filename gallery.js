/* Mods, Skins and Prized gallery. A showcase only: no payments, no mod files stored here.
   The database (database-update.sql) enforces who may add, hide, remove or verify. */
window.makeGallery = function (app) {
"use strict";
const { sb, el, need, attempt, toast, dialog, form, field, source, empty, route, badge, isVip } = app;
const me = () => app.me();
const DISCLAIMER = "Unofficial fan community—not affiliated with Maleo (Bus Simulator Indonesia) or any real-world bus operators. This site is a showcase only; we do not process payments, verify off-site deals, or claim ownership of user-submitted content. Deal directly with creators at your own discretion.";
const PERMISSION = "I made this skin/mod or have permission to share it, and I am only sharing my own contact details.";
const CATS = { mod: "Mod", skin: "Skin", prized: "Prized" };
const MAX_IMAGE = 5 * 1024 * 1024;
const FIELDS = "*, who:profiles!listings_creator_fkey(id,name,role,verified)";
const LINK = /^https:\/\/(drive\.google\.com|www\.mediafire\.com|mediafire\.com)\//;

/* ---------- generic side views (front is on the left) ---------- */
const BUSES = {
  "Lanka Ashok Leyland Viking": { x0: 50, x1: 910, top: 72, front: 34, back: 18, nose: 0, win: [100, 78, 8], doors: [68, 772], wheels: [220, 725], r: 42 },
  "Ashok Leyland Lynx":         { x0: 140, x1: 820, top: 90, front: 40, back: 18, nose: 0, win: [116, 70, 6], doors: [160, 706], wheels: [285, 660], r: 39 },
  "Tata LP 1510":               { x0: 50, x1: 910, top: 80, front: 22, back: 18, nose: 92, win: [108, 72, 7], doors: [160, 775], wheels: [112, 715], r: 42 },
  "Mitsubishi Fuso Rosa":       { x0: 200, x1: 772, top: 106, front: 78, back: 32, nose: 0, win: [132, 66, 5], doors: [262], wheels: [300, 668], r: 36 },
  "Highway Coach (Yutong type)": { x0: 40, x1: 920, top: 44, front: 70, back: 26, nose: 0, win: [70, 94, 9], doors: [96], wheels: [215, 715, 802], r: 40 }
};
const W = 960, H = 360, FLOOR = 282;
function bodyPath(c, b) {
  const x = b.x0 + b.nose, hood = 196;
  c.beginPath();
  c.moveTo(b.x0, FLOOR);
  if (b.nose) { c.lineTo(b.x0, hood + 12); c.quadraticCurveTo(b.x0, hood, b.x0 + 14, hood - 2); c.lineTo(x, hood - 14); }
  c.lineTo(x, b.top + b.front);
  c.quadraticCurveTo(x, b.top, x + b.front, b.top);
  c.lineTo(b.x1 - b.back, b.top);
  c.quadraticCurveTo(b.x1, b.top, b.x1, b.top + b.back);
  c.lineTo(b.x1, FLOOR);
  c.closePath();
}
function box(c, x, y, w, h, r, fill) {
  c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); c.fillStyle = fill; c.fill();
}
function drawBus(canvas, model, skin, fit) {
  const b = BUSES[model], c = canvas.getContext("2d");
  canvas.width = W; canvas.height = H;
  const back = c.createLinearGradient(0, 0, 0, H);
  back.addColorStop(0, "#1c1c24"); back.addColorStop(1, "#0b0b0e");
  c.fillStyle = back; c.fillRect(0, 0, W, H);
  box(c, b.x0, 316, b.x1 - b.x0, 12, 6, "rgba(0,0,0,.55)");
  c.save(); bodyPath(c, b); c.clip();
  c.fillStyle = "#d8d8de"; c.fillRect(0, 0, W, H);
  if (skin) {                                        // the skin is stretched over the body; the sliders pick the part
    const bw = b.x1 - b.x0, bh = FLOOR - b.top, k = Math.max(bw / skin.width, bh / skin.height) * fit.zoom;
    c.drawImage(skin, b.x0 - (skin.width * k - bw) * fit.x, b.top - (skin.height * k - bh) * fit.y, skin.width * k, skin.height * k);
  }
  const shade = c.createLinearGradient(0, b.top, 0, FLOOR);
  shade.addColorStop(0, "rgba(255,255,255,.22)"); shade.addColorStop(0.35, "rgba(255,255,255,0)"); shade.addColorStop(1, "rgba(0,0,0,.28)");
  c.fillStyle = shade; c.fillRect(0, 0, W, H);
  c.restore();
  bodyPath(c, b); c.lineWidth = 4; c.strokeStyle = "#08080a"; c.stroke();
  const glass = "#1b2a3a", [wy, wh, count] = b.win, start = b.x0 + b.nose + 16, end = b.x1 - 18, step = (end - start) / count;
  for (let i = 0; i < count; i++) {
    box(c, start + i * step + 3, wy, step - 8, wh, 8, glass);
    box(c, start + i * step + 9, wy + 6, (step - 8) * 0.22, wh - 12, 4, "rgba(255,255,255,.09)");
  }
  for (const d of b.doors) {
    const x = d + (b.nose ? b.nose * 0.3 : 0);
    box(c, x, wy - 4, 62, FLOOR - wy - 2, 6, "#101820");
    box(c, x + 5, wy + 2, 24, FLOOR - wy - 20, 3, glass); box(c, x + 33, wy + 2, 24, FLOOR - wy - 20, 3, glass);
  }
  box(c, b.x0 - 8, FLOOR - 16, 30, 20, 5, "#17171c"); box(c, b.x1 - 22, FLOOR - 16, 30, 20, 5, "#17171c");
  box(c, b.x0 + 2, FLOOR - 46, 14, 20, 4, "#ffe9a3"); box(c, b.x1 - 14, FLOOR - 52, 10, 28, 3, "#d5202c");
  for (const x of b.wheels) {
    for (const [r, color] of [[b.r + 9, "#0a0a0d"], [b.r, "#1a1a1f"], [b.r * 0.55, "#b9bcc4"], [b.r * 0.2, "#4a4c55"]]) {
      c.beginPath(); c.arc(x, FLOOR, r, 0, Math.PI * 2); c.fillStyle = color; c.fill();
    }
  }
  c.fillStyle = "rgba(255,255,255,.5)"; c.font = "16px system-ui, sans-serif"; c.fillText(model + " · generic side view", 20, 346);
}
function watermark(c, w, h, handle) {
  const text = `${handle} • PRIZED • ${app.appName}`, size = Math.max(13, Math.round(w / 34));
  c.save();
  c.translate(w / 2, h / 2); c.rotate(-0.42);
  c.font = `700 ${size}px system-ui, sans-serif`; c.textAlign = "center";
  c.fillStyle = "rgba(255,255,255,.3)"; c.strokeStyle = "rgba(0,0,0,.25)"; c.lineWidth = 2;
  const gap = c.measureText(text).width + size * 3, rows = size * 4;
  for (let y = -w; y <= w; y += rows) for (let x = -w - ((y / rows) % 2 ? gap / 2 : 0); x <= w; x += gap) { c.strokeText(text, x, y); c.fillText(text, x, y); }
  c.restore();
}
/* shrink, watermark if Prized, and compress. Prized previews are kept small on purpose. */
function exportPreview(picture, category) {
  const limit = category === "prized" ? 640 : 960, k = Math.min(1, limit / Math.max(picture.width, picture.height));
  const out = el("canvas", { width: Math.max(1, Math.round(picture.width * k)), height: Math.max(1, Math.round(picture.height * k)) });
  const c = out.getContext("2d");
  c.drawImage(picture, 0, 0, out.width, out.height);
  if (category === "prized") watermark(c, out.width, out.height, me().name);
  const blob = (type, q) => new Promise(done => out.toBlob(done, type, q));
  return blob("image/webp", 0.8).then(b => (b && b.type === "image/webp" ? b : blob("image/jpeg", 0.82)));   // some iPhones cannot make WebP
}
async function readPicture(file, types) {
  if (!types.includes(file.type)) throw new Error(types.length === 1 ? "That must be a .png file." : "Choose a JPG, PNG or WEBP picture.");
  if (file.size > MAX_IMAGE) throw new Error("Pictures can be 5 MB at most.");
  try { return await createImageBitmap(file); } catch (e) { throw new Error("That picture could not be read."); }
}

/* ---------- contact links ---------- */
function cleanContact(type, text) {
  let v = text.trim().replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me|instagram\.com|wa\.me)\//i, "").replace(/^@/, "").replace(/\/+$/, "").split("?")[0];
  if (type === "whatsapp") {
    v = v.replace(/[\s\-+().]/g, "");
    if (v.startsWith("0")) v = "94" + v.slice(1);
    if (!/^[1-9]\d{7,14}$/.test(v)) throw new Error("Enter a valid WhatsApp number.");
  } else if (type === "telegram" && !/^[A-Za-z0-9_]{4,32}$/.test(v)) throw new Error("Enter your Telegram username, for example kasun_skins.");
  else if (type === "instagram" && !/^[A-Za-z0-9._]{1,30}$/.test(v)) throw new Error("Enter your Instagram username.");
  return v;
}
const contactUrl = l => ({ telegram: "https://t.me/", instagram: "https://instagram.com/", whatsapp: "https://wa.me/" })[l.contact_type] + encodeURIComponent(l.contact_value);
const tag = l => el("span", { class: "tag " + l.category }, CATS[l.category]);
const picture = (l, extra) => source(el("img", { alt: `${l.title}, ${l.bus_model}`, loading: "lazy", decoding: "async", class: extra || "" }), l.preview_path, "gallery");
const outward = (label, href, gold) => el("a", { class: "btn" + (gold ? " gold" : ""), href, target: "_blank", rel: "noopener noreferrer" }, label);

/* ---------- cards and detail ---------- */
function card(l, reload) {
  return el("button", { class: "item", type: "button", onclick: () => detail(l, reload) },
    el("div", { class: "shot" }, picture(l), tag(l), l.status !== "visible" ? el("span", { class: "tag off" }, "Hidden") : null),
    el("div", { class: "info" }, el("b", { class: "clip" }, l.title), el("span", { class: "sub clip" }, l.bus_model),
      el("span", { class: "sub clip" }, "@" + l.who.name, l.who.verified ? el("span", { class: "tick", title: "Verified Creator" }, " ✓") : null),
      el("span", { class: "sub" }, Number(l.size_mb) + " MB")));
}
function detail(l, reload) {
  const who = l.who, mine = who.id === me().id, admin = isVip(me()) && (me().role === "super_admin" || who.role === "member" || mine);
  const d = dialog(l.title,
    picture(l, "media"),
    el("div", { class: "actions" }, tag(l), l.status !== "visible" ? el("span", { class: "tag off" }, "Hidden by admin") : null),
    el("p", {}, `${l.bus_model} · ${Number(l.size_mb)} MB`),
    el("p", {}, el("a", { class: "name", href: "#/u/" + who.id }, "@" + who.name), badge(who)),
    l.category === "prized" ? el("p", { class: "warn" }, DISCLAIMER) : null,
    el("div", { class: "actions" },
      l.download_url && LINK.test(l.download_url) ? outward("Download", l.download_url, true) : null,
      l.contact_type ? outward("Message Creator", contactUrl(l), l.category === "prized") : null,
      !mine ? el("button", { class: "btn", onclick: () => report(l) }, "Report Listing") : null,
      mine && l.status === "visible" ? [el("button", { class: "btn small", onclick: () => edit(l, () => { d.close(); reload(); }) }, "Edit"),
        el("button", { class: "btn small red", onclick: () => removeOwn(l, () => { d.close(); reload(); }) }, "Delete")] : null,
      admin ? [l.status === "visible" ? el("button", { class: "btn small", onclick: () => moderate(l, "hide", () => { d.close(); reload(); }) }, "Hide")
          : el("button", { class: "btn small", onclick: () => moderate(l, "approve", () => { d.close(); reload(); }) }, "Approve"),
        el("button", { class: "btn small red", onclick: () => moderate(l, "remove", () => { d.close(); reload(); }) }, "Remove")] : null));
}
function report(l) {
  const reason = el("select", { name: "reason" }, [["stolen", "Stolen or re-uploaded"], ["broken_link", "Broken link"], ["scam", "Scam"], ["other", "Something else"]]
    .map(([v, t]) => el("option", { value: v }, t)));
  const d = dialog("Report Listing", form("Send report", async f => {
    const result = await sb.from("reports").insert({ listing_id: l.id, reporter: me().id, reason: reason.value, details: f.details.value.trim() });
    if (result.error && /reports_once|duplicate/.test(result.error.message)) throw new Error("You already reported this. An admin will look at it.");
    need(result);
    d.close(); toast("Report sent to the admins");
  }, el("label", {}, "What is wrong?", reason), el("label", {}, "Details (optional)", el("textarea", { name: "details", maxlength: 500 }))));
}
function removeOwn(l, after) {
  if (!confirm("Delete this listing?")) return;
  attempt(async () => {
    const rows = need(await sb.from("listings").delete().eq("id", l.id).select());
    if (!rows.length) throw new Error("This listing is waiting for an admin, so it cannot be deleted now.");
    await sb.storage.from("gallery").remove([l.preview_path]);
    toast("Deleted"); after();
  });
}
function moderate(l, action, after) {
  if (action === "remove" && !confirm(`Remove “${l.title}” for good?`)) return;
  attempt(async () => {
    need(await sb.rpc("moderate_listing", { listing: l.id, action }));
    if (action === "remove") await sb.storage.from("gallery").remove([l.preview_path]);
    toast({ approve: "Approved", hide: "Hidden", remove: "Removed" }[action]); after();
  });
}
function edit(l, after) {
  const free = l.category !== "prized";
  const d = dialog("Edit listing", form("Save", async f => {
    const change = { title: f.title.value.trim(), size_mb: Number(f.size.value) };
    if (free) { change.download_url = f.link.value.trim(); if (!LINK.test(change.download_url)) throw new Error("Use a Google Drive or MediaFire link."); }
    const type = f.contact_type.value;
    change.contact_type = type || null;
    change.contact_value = type ? cleanContact(type, f.contact.value) : null;
    const rows = need(await sb.from("listings").update(change).eq("id", l.id).select());
    if (!rows.length) throw new Error("not_allowed");
    d.close(); toast("Saved"); after();
  }, field("Title", { name: "title", required: true, minlength: 2, maxlength: 80, value: l.title }),
    field("File size (MB)", { name: "size", type: "number", step: "0.1", min: "0.1", max: "5000", required: true, value: Number(l.size_mb) }),
    free ? field("Download link (Google Drive or MediaFire)", { name: "link", type: "url", required: true, value: l.download_url }) : null,
    contactFields(l.category, l.contact_type, l.contact_value)));
}
function contactFields(category, type, value) {
  const select = el("select", { name: "contact_type" },
    [["telegram", "Telegram username (best)"], ["instagram", "Instagram"], ["whatsapp", "WhatsApp number (optional, members will see it)"], ["", "No contact button"]]
      .map(([v, t]) => el("option", { value: v }, t)));
  select.value = type === undefined ? "telegram" : type || "";
  return [el("label", {}, "How can people message you?", select), field("Username or number", { name: "contact", maxlength: 60, value: value || "" })];
}

/* ---------- add a listing ---------- */
function addListing() {
  let skin = null, manual = null, photo = null;
  const fit = { zoom: 1, x: 0.5, y: 0.5 };
  const canvas = el("canvas", { class: "busview", "aria-label": "Side view preview" }), hint = el("p", { class: "note" });
  const category = el("select", { name: "category" }, el("option", { value: "mod" }, "Mod"), el("option", { value: "skin" }, "Skin"), el("option", { value: "prized" }, "Prized (showcase only)"));
  const bus = el("select", { name: "bus" }, Object.keys(BUSES).map(n => el("option", { value: n }, n)), el("option", { value: "" }, "Other bus"));
  const other = field("Bus model name", { name: "other", maxlength: 60 });
  const skinInput = el("input", { type: "file", name: "skin", accept: "image/png" });
  const manualInput = el("input", { type: "file", name: "manual", accept: "image/png" });
  const photoInput = el("input", { type: "file", name: "photo", accept: "image/jpeg,image/png,image/webp" });
  const size = el("input", { name: "size", type: "number", step: "0.1", min: "0.1", max: "5000", required: true });
  const link = field("Download link (Google Drive or MediaFire)", { name: "link", type: "url", placeholder: "https://drive.google.com/…" });
  const agree = el("input", { type: "checkbox", name: "agree" });
  const slider = (label, key, min, max) => el("label", {}, label, el("input", { type: "range", min, max, step: "0.01", value: fit[key], oninput: e => { fit[key] = Number(e.target.value); draw(); } }));
  const sliders = el("div", { class: "sliders" }, slider("Zoom", "zoom", "1", "4"), slider("Left / right", "x", "0", "1"), slider("Up / down", "y", "0", "1"));
  const skinPart = el("div", { class: "stack" }, el("label", {}, "Skin file (.png, 5 MB at most). It is only used to make the preview.", skinInput), sliders,
    el("label", {}, "Skin does not line up? Upload your own side-view picture (.png)", manualInput));
  const photoPart = el("label", {}, "Preview picture (5 MB at most)", photoInput);
  const warning = el("p", { class: "warn" }, DISCLAIMER);

  function draw() {
    const cat = category.value, model = bus.value, shown = cat === "mod" ? photo : manual || skin;
    let ready = false;
    if (cat !== "mod" && !manual && model) { drawBus(canvas, model, skin, fit); ready = true; }
    else if (shown) { canvas.width = shown.width; canvas.height = shown.height; canvas.getContext("2d").drawImage(shown, 0, 0); ready = true; }
    if (ready && cat === "prized") watermark(canvas.getContext("2d"), canvas.width, canvas.height, me().name);
    canvas.hidden = !ready;
    sliders.hidden = !(skin && !manual && model);
    hint.textContent = cat === "mod" ? "" : manual ? "Using your own side-view picture." : model ? "This is a simple side view. It can look different in the game." : "For another bus, upload your own side-view picture.";
  }
  function sync() {
    const cat = category.value;
    skinPart.hidden = cat === "mod"; photoPart.hidden = cat !== "mod";
    link.hidden = cat === "prized"; warning.hidden = cat !== "prized"; other.hidden = bus.value !== "";
    draw();
  }
  const pick = (input, types, set) => input.addEventListener("change", () => attempt(async () => {
    set(null); draw();
    const file = input.files[0];
    if (!file) return;
    try { set(await readPicture(file, types)); } catch (e) { input.value = ""; throw e; }
    if (input === skinInput && !size.value) size.value = Math.max(0.1, file.size / 1048576).toFixed(1);
    draw();
  }));
  pick(skinInput, ["image/png"], v => (skin = v));
  pick(manualInput, ["image/png"], v => (manual = v));
  pick(photoInput, ["image/jpeg", "image/png", "image/webp"], v => (photo = v));
  category.onchange = bus.onchange = sync;

  const d = dialog("Add to Gallery", form("Publish", async f => {
    const cat = category.value, model = bus.value || f.other.value.trim();
    const title = f.title.value.trim(), url = f.link.value.trim(), type = f.contact_type.value;
    if (title.length < 2) throw new Error("Add a title.");
    if (model.length < 2) throw new Error("Type the bus model name.");
    if (cat === "mod" && !photo) throw new Error("Choose a preview picture.");
    if (cat !== "mod" && !manual && !(skin && bus.value)) throw new Error(bus.value ? "Choose your skin .png or a side-view picture." : "Upload your own side-view picture for this bus.");
    if (cat !== "prized" && !LINK.test(url)) throw new Error("Use a Google Drive or MediaFire link.");
    if (cat === "prized" && !type) throw new Error("A Prized listing needs a way to message you.");
    const contact = type ? cleanContact(type, f.contact.value) : null;
    if (!agree.checked) throw new Error("Tick the box to confirm you may share this.");
    let finished = cat === "mod" ? photo : manual;
    if (!finished) { finished = el("canvas", {}); drawBus(finished, bus.value, skin, fit); }
    const blob = await exportPreview(finished, cat);
    const id = crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2);
    const path = `${me().id}/${id}.${blob.type === "image/webp" ? "webp" : "jpg"}`;
    need(await sb.storage.from("gallery").upload(path, blob, { contentType: blob.type, cacheControl: "31536000" }));
    const result = await sb.from("listings").insert({ creator: me().id, category: cat, title, bus_model: model, preview_path: path, size_mb: Number(size.value),
      download_url: cat === "prized" ? null : url, contact_type: type || null, contact_value: contact, permission_confirmed: true });
    if (result.error) { await sb.storage.from("gallery").remove([path]); throw result.error; }
    d.close(); toast("Published");
    const target = "#/gallery/" + cat;
    if (location.hash === target) route(); else location.hash = target;
  },
    el("label", {}, "Type", category), field("Title", { name: "title", required: true, minlength: 2, maxlength: 80 }),
    el("label", {}, "Bus base model", bus), other, photoPart, skinPart, canvas, hint,
    el("label", {}, "File size in MB (of the file people get)", size), link, contactFields("", undefined, ""), warning,
    el("label", { class: "row" }, agree, el("span", {}, PERMISSION))));
  sync();
}

/* ---------- gallery page ---------- */
async function page(box, tab) {
  const current = CATS[tab] ? tab : "all";
  box.append(el("div", { class: "who" }, el("h2", { class: "grow" }, "Gallery"), el("button", { class: "btn gold small", onclick: addListing }, "＋ Add listing")),
    el("div", { class: "tabs" }, [["all", "All"], ["mod", "Mods"], ["skin", "Skins"], ["prized", "Prized"]].map(([k, label]) =>
      el("button", { "aria-pressed": String(k === current), onclick: () => (location.hash = "#/gallery/" + k) }, label))));
  if (current === "prized") box.append(el("p", { class: "warn" }, DISCLAIMER));
  const list = el("div", { class: "gallery" }), more = el("button", { class: "btn", hidden: true }, "Show more"), none = el("div", {});
  box.append(list, none, more);
  let from = 0;
  const load = () => attempt(async () => {
    let query = sb.from("listings").select(FIELDS);
    if (current !== "all") query = query.eq("category", current);
    const rows = need(await query.order("created_at", { ascending: false }).range(from, from + 23));
    from += rows.length;
    list.append(...rows.map(l => card(l, route)));
    if (!from) none.replaceChildren(empty("Nothing here yet."));
    more.hidden = rows.length < 24;
  });
  more.onclick = load;
  await load();
}

/* ---------- admin: reported and hidden listings ---------- */
async function queue(box) {
  const items = need(await sb.rpc("moderation_queue"));
  if (!items.length) return void box.append(empty("Nothing to check. No open reports."));
  const words = { stolen: "Stolen / re-uploaded", broken_link: "Broken link", scam: "Scam", other: "Other" };
  const boss = me().role === "super_admin";
  box.append(el("div", { class: "people" }, items.map(l => {
    const locked = l.creator_role === "super_admin" || (l.creator_role === "admin" && !boss) || l.creator === me().id;
    const act = (label, run, red) => el("button", { class: "btn small" + (red ? " red" : ""), onclick: run }, label);
    return el("div", { class: "card", "data-listing": l.title },
      picture(l, "media"),
      el("div", { class: "actions" }, tag(l), l.status === "hidden" ? el("span", { class: "tag off" }, "Hidden") : null),
      el("b", {}, l.title),
      el("p", { class: "sub" }, `${l.bus_model} · by @${l.creator_name}${l.verified ? " ✓" : ""} · hidden/removed listings: ${l.strikes}${l.creator_status !== "active" ? " · " + l.creator_status.toUpperCase() : ""}`),
      l.download_url && LINK.test(l.download_url) ? el("a", { class: "link", href: l.download_url, target: "_blank", rel: "noopener noreferrer" }, "Check the download link") : null,
      l.reports.map(r => el("p", { class: "text" }, `${words[r.reason]} (from ${r.by})${r.details ? ": " + r.details : ""}`)),
      el("div", { class: "actions" },
        locked && l.creator !== me().id ? el("span", { class: "sub" }, "Only a Super Admin can act on this account.") : [
          act("Approve", () => moderate(l, "approve", route)),
          l.status === "visible" ? act("Hide", () => moderate(l, "hide", route)) : null,
          act("Remove", () => moderate(l, "remove", route), true)],
        !locked && l.creator_status !== "banned" ? act("Ban creator", () => confirm(`Ban ${l.creator_name}? All their listings disappear for members.`) && attempt(async () => {
          need(await sb.rpc("admin_set_status", { target: l.creator, new_status: "banned" })); toast("Banned"); route();
        }), true) : null));
  })));
}
return { page, queue, DISCLAIMER };
};
