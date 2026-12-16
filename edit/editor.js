// Site editor for the OSU Aviation Study Hub. No build step, no server: it reads the content files,
// lets you edit them with forms, and publishes by committing to GitHub with a token stored only in this browser.
(() => {
"use strict";
const F = window.ContentFormat;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  keys(p) { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(p)) out.push(k); } } catch (e) {} return out; }
};
const el = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };

// ---------- connection ----------
function guessRepo() {
  const h = location.hostname;
  if (h.endsWith(".github.io")) return { owner: h.split(".")[0], repo: location.pathname.split("/")[1] || "", branch: "main" };
  return { owner: "noahboutplanes", repo: "osu-2501-study-deck", branch: "main" };
}
const CFG_KEY = "osuedit.cfg";
const cfg = Object.assign(guessRepo(), LS.get(CFG_KEY, {}));
const saveCfg = () => LS.set(CFG_KEY, cfg);
const api = (method, p, body) => fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/${p}`, {
  method, cache: "no-store",
  headers: { Authorization: "Bearer " + cfg.token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(body ? { "Content-Type": "application/json" } : {}) },
  body: body ? JSON.stringify(body) : undefined
});
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0)));
const b64enc = s => { const b = new TextEncoder().encode(s); let out = ""; for (let i = 0; i < b.length; i += 0x8000) out += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(out); };
const encPath = p => p.split("/").map(encodeURIComponent).join("/");

// ---------- files ----------
const FILES = {};
const DEPTH = p => p === "data/rare-air.js" ? 3 : (p === "data/courses.js" || p === "data/site.js") ? 1 : 2;
const SITE = "data/site.js", LIST = "data/courses.js", PA = "data/practice-area.js", RA = "data/rare-air.js";
const cpath = id => `courses/${id}.js`;
const DRAFT = "osuedit.draft.";
const conflicts = [];
const textOf = f => F.stringify(f.prefix, f.data, f.depth);

async function readRemote(path) {
  if (cfg.token) {
    const r = await api("GET", `contents/${encPath(path)}?ref=${encodeURIComponent(cfg.branch)}`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`GitHub said ${r.status} reading ${path}. Check the connection settings.`);
    const j = await r.json();
    return { text: b64dec(j.content), sha: j.sha };
  }
  const r = await fetch(path + "?nocache=" + Date.now(), { cache: "no-store" });
  if (!r.ok) return null;
  return { text: await r.text(), sha: null };
}
async function loadFile(path) {
  const got = await readRemote(path);
  const d = LS.get(DRAFT + path, null);
  if (!got) {
    if (d && d.base === "") { FILES[path] = { path, depth: DEPTH(path), text: "", sha: null, isNew: true, ...F.parse(d.text), dirty: true }; }
    return FILES[path] || null;
  }
  const f = FILES[path] = { path, depth: DEPTH(path), text: got.text, sha: got.sha, ...F.parse(got.text), dirty: false };
  if (d) {
    if (d.base === got.text) { f.data = F.parse(d.text).data; f.dirty = textOf(f) !== f.text; }
    else conflicts.push(path);
  }
  return f;
}
let touchT = {};
function touch(path, now) {
  const f = FILES[path]; if (!f) return;
  const run = () => {
    const t = textOf(f); f.dirty = f.isNew || t !== f.text;
    if (f.dirty) LS.set(DRAFT + path, { base: f.text, text: t }); else LS.del(DRAFT + path);
    updatePub(); navCounts();
  };
  clearTimeout(touchT[path]);
  if (now) run(); else touchT[path] = setTimeout(run, 250);
}
const dirtyFiles = () => Object.values(FILES).filter(f => f.dirty);
function flushTouches() { for (const p in touchT) { clearTimeout(touchT[p]); } for (const p in FILES) touch(p, true); }

// ---------- reference helpers ----------
const course = id => FILES[cpath(id)] && FILES[cpath(id)].data;
const courseList = () => FILES[LIST].data;
const sharedMan = () => (course("2501") && course("2501").man) || [];
const decksOf = c => [...new Set((c.cards || []).filter(Boolean).map(x => x[0]))];
const manNamesOf = (id) => { const c = course(id); if (!c) return []; return [...(id === "2501" ? [] : (c.useMan || [])), ...(c.man || []).map(m => m.n)]; };
const TIERS = ["", "1 · Troposphere (most common, 10 pts)", "2 · Stratosphere (25 pts)", "3 · Mesosphere (50 pts)", "4 · Thermosphere (75 pts)", "5 · Exosphere (rarest, 100 pts)"];

function renameMan(id, old, nu) {
  if (!old || old === nu) return;
  const fix = (cid) => {
    const c = course(cid); if (!c) return;
    let hit = false;
    (c.targets || []).forEach(t => { if (Array.isArray(t.m)) t.m = t.m.map(x => { if (x === old) { hit = true; return nu; } return x; }); });
    if (cid !== id && Array.isArray(c.useMan)) c.useMan = c.useMan.map(x => { if (x === old) { hit = true; return nu; } return x; });
    if (cid !== id && c.manPatch && c.manPatch[old]) { c.manPatch[nu] = c.manPatch[old]; delete c.manPatch[old]; hit = true; }
    if (hit) touch(cpath(cid));
  };
  fix(id);
  if (id === "2501") courseList().forEach(c => { if (c.id !== "2501" && course(c.id) && (course(c.id).useMan || []).includes(old)) fix(c.id); });
}
const usersOfMan = n => courseList().filter(c => c.id !== "2501" && course(c.id) && (course(c.id).useMan || []).includes(n)).map(c => c.id);

// ---------- views ----------
// A view is a list of items (with a form per item) or a single form on one object.
function views() {
  const out = [];
  out.push({ group: "Site", id: "courses", label: "Course list", path: LIST, kind: "list", arr: () => courseList(),
    note: "The courses on the home page, in this order. A course shows \"Ready\" once it has study content.",
    sum: c => `${c.id} ${c.n}`, sub: c => c.content ? "Ready" : "In progress",
    blank: () => ({ id: "", n: "New course", t: "", content: false }),
    fields: [
      { k: "id", label: "Course code", type: "text", ro: c => !!c.content && !!FILES[cpath(c.id)] && !FILES[cpath(c.id)].isNew, help: "Locked once the course has content, because the content file and saved progress use it." },
      { k: "n", label: "Short name", type: "text", help: "Shown after the code, e.g. 2501 Commercial Stage I." },
      { k: "t", label: "Official title", type: "text" },
      { k: "content", label: "Study content", type: "custom", render: courseContentField }
    ] });

  if (FILES[SITE]) out.push({ group: "Site", id: "settings", label: "Report an issue", path: SITE, kind: "form", obj: () => FILES[SITE].data.report,
    note: "Friends can press \"Report an issue\" on any flashcard, quiz question, maneuver or Rare Air prompt. Reports go to your Google Form, so your email stays private and nobody needs an account. The buttons stay hidden until a form link is set.",
    fields: [{ k: "form", label: "Google Form pre-filled link", type: "text", help: "Setup (about 2 minutes): 1. At forms.google.com make a blank form with two Paragraph questions: \"Item\" and \"What's wrong\". 2. Open the ⋮ menu > Get pre-filled link. 3. Type ITEM in the first answer and NOTE in the second, press Get link, then Copy link. 4. Paste it here and publish. Responses show up in the form's Responses tab (or link a Google Sheet, and turn on email notifications there)." },
      { k: "form", label: "Status", type: "custom", render: (r, box) => { box.innerHTML = /docs\.google\.com\/forms\/.+entry\.\d+=ITEM/.test(r.form || "") && /entry\.\d+=NOTE/.test(r.form || "") ? `<div class="help" style="color:var(--color-success)">Link looks right. The buttons will show once you publish.</div>` : `<div class="help">${r.form ? "This doesn't look like a pre-filled link with ITEM and NOTE in it yet." : "No form set, so the buttons are hidden."}</div>`; } }] });
  for (const c of courseList()) {
    const p = cpath(c.id), d = course(c.id);
    if (!c.content || !d) continue;
    const g = `${c.id} ${c.n}`, is2501 = c.id === "2501";
    out.push({ group: g, id: `${c.id}/ov`, label: "Overview and notes", path: p, kind: "form", obj: () => course(c.id),
      note: is2501 ? "2501's maneuvers are shared: other courses borrow them by name in their own Overview." : "",
      fields: [
        { k: "sub", label: "Subtitle on the course page", type: "area" },
        { k: "mnote", label: "Note above the maneuvers", type: "area" },
        { k: "knote", label: "Grading note (What's tested tab)", type: "area" },
        ...(is2501 ? [] : [
          { k: "useMan", label: "Maneuvers borrowed from 2501", type: "checks", opts: () => sharedMan().map(m => m.n), help: "Same C172S procedures. Untick to drop one from this course." },
          { k: "manPatch", label: "Changes to borrowed maneuvers (advanced)", type: "json", help: "Optional. Per maneuver name, fields that replace 2501's, e.g. commercial ACS tolerances: {\"Steep turns\": {\"acs\": \"...\"}}. Leave {} if none." }
        ])
      ] });
    out.push({ group: g, id: `${c.id}/ev`, label: "Check events", path: p, kind: "list", arr: () => course(c.id).events,
      note: "Block tests, progress checks and stage checks, shown on the What's tested tab.",
      sum: e => e[0], sub: e => e[1], blank: () => ["New check", "", "", "", ""],
      remap: map => { course(c.id).targets.forEach(t => { if (t.ev >= 0) t.ev = map(t.ev); }); },
      fields: [
        { k: 0, label: "Name", type: "text" }, { k: 1, label: "When", type: "text" },
        { k: 2, label: "What's tested", type: "area" }, { k: 3, label: "Standard", type: "text", help: "e.g. 80% or Private ACS" },
        { k: 4, label: "Study tip", type: "text", help: "e.g. Flashcards: Speeds, Regs" }
      ] });
    out.push({ group: g, id: `${c.id}/tg`, label: "Study targets", path: p, kind: "list", arr: () => course(c.id).targets,
      note: "The buttons on the course page (what you're studying for). Each picks its flashcard decks and maneuvers.",
      sum: t => t.n, sub: t => t.k, blank: () => ({ id: "new", n: "New target", k: "", ev: -1, d: "ALL", m: "all" }),
      fields: [
        { k: "n", label: "Name", type: "text" }, { k: "k", label: "Kind (small line under the name)", type: "text" },
        { k: "x", label: "Description on the study page", type: "area", help: "Leave empty to use the check event's \"What's tested\" and standard." },
        { k: "id", label: "Link id", type: "text", help: "Part of the page address. Changing it breaks old bookmarks." },
        { k: "ev", label: "Check event", type: "select", opts: () => [[-1, "None"], ...course(c.id).events.map((e, i) => [i, e[0]])] },
        { k: "of", label: "Show as an option inside", type: "select", help: "Pick a check to list this as a smaller option inside that check's row, e.g. oral prep for a stage check.", opts: t => [[undefined, "Its own row"], ...course(c.id).targets.filter(x => x !== t && !x.of && x.id !== "all").map(x => [x.id, x.n])] },
        { k: "on", label: "Option label (when shown inside a check)", type: "text", help: "e.g. Oral prep only" },
        { k: "d", label: "Flashcard decks (quiz questions follow the same decks)", type: "checks", all: "ALL", allLabel: "All decks", opts: () => decksOf(course(c.id)) },
        { k: "m", label: "Maneuvers", type: "checks", all: "all", allLabel: "All maneuvers", opts: () => manNamesOf(c.id) }
      ] });
    out.push({ group: g, id: `${c.id}/cards`, label: "Flashcards", path: p, kind: "list", arr: () => course(c.id).cards, cards: true,
      count: () => course(c.id).cards.filter(Boolean).length,
      note: "New cards go at the end so everyone's saved progress stays matched. Deleting a card keeps its slot (as an empty entry).",
      sum: x => x[1], sub: x => x[0], blank: () => { const l = course(c.id).cards.filter(Boolean).pop(); return [l ? l[0] : "General", "", "", ""]; },
      fields: [
        { k: 0, label: "Deck", type: "text", list: () => decksOf(course(c.id)), help: "Pick an existing deck or type a new one." },
        { k: 1, label: "Question", type: "area" },
        { k: 2, label: "Answer", type: "html", help: "Wrap key words in <b>bold</b>." },
        { k: 3, label: "Reference", type: "text", help: "e.g. 91.155, POH Sec. 2" }
      ] });
    out.push({ group: g, id: `${c.id}/quiz`, label: "Quiz", path: p, kind: "list", arr: () => course(c.id).quiz,
      note: "Multiple choice, fill-in-the-blank and free response. Questions are picked by deck, like the flashcards.",
      sum: q => q.q, sub: q => ({ mc: "Multiple choice", fill: "Fill-in", frq: "Free response" }[q.t] || q.t) + " · " + q.d,
      blank: () => ({ t: "mc", d: decksOf(course(c.id))[0] || "General", q: "", o: ["", "", "", ""], a: 0, e: "" }),
      fields: [
        { k: "t", label: "Type", type: "select", opts: () => [["mc", "Multiple choice"], ["fill", "Fill in the blank"], ["frq", "Free response"]], rerender: true, set: setQuizType },
        { k: "d", label: "Deck", type: "text", list: () => decksOf(course(c.id)) },
        { k: "q", label: "Question", type: "area" },
        { k: "o", label: "Options (pick the correct one)", type: "choices", when: q => q.t === "mc" },
        { k: "a", label: "Accepted answers, one per line", type: "lines", when: q => q.t === "fill", help: "Matching ignores case and spacing." },
        { k: "k", label: "Key points, one per line", type: "lines", when: q => q.t === "frq", help: "The answer is scored against these." },
        { k: "e", label: "Explanation shown after answering", type: "area" }
      ] });
    out.push({ group: g, id: `${c.id}/man`, label: "Maneuvers", path: p, kind: "list", arr: () => course(c.id).man,
      note: is2501 ? "Shared C172S procedures. Renaming one updates every course that borrows it." : `This course's own maneuvers. It also borrows ${(d.useMan || []).length} from 2501 (see Overview and notes).`,
      sum: m => m.n, sub: m => m.g, blank: () => ({ g: (course(c.id).man.slice(-1)[0] || {}).g || "Maneuvers", n: "New maneuver", f: [], acs: "", s: [] }),
      beforeDelete: m => { const u = is2501 ? usersOfMan(m.n) : []; return u.length ? `"${m.n}" is also used by ${u.join(", ")}. Delete it anyway?` : null; },
      fields: [
        { k: "n", label: "Name", type: "text", rename: (o, n) => renameMan(c.id, o, n) },
        { k: "g", label: "Group", type: "text", list: () => [...new Set(course(c.id).man.map(m => m.g))] },
        { k: "f", label: "Quick facts, one per line as  Label | value", type: "pairs", help: "e.g.  VR | 55 KIAS" },
        { k: "acs", label: "Standards (ACS tolerances)", type: "area" },
        { k: "s", label: "Steps, one per line", type: "lines", tall: true, help: "A line starting with PH: is a phase heading, e.g. PH:Downwind" }
      ] });
  }

  const pa = () => FILES[PA].data, G = "Practice area";
  out.push({ group: G, id: "pa/lm", label: "Landmarks", path: PA, kind: "list", arr: () => pa().landmarks,
    sum: l => l[0], sub: l => l[3] ? "photo" : "", blank: () => ["New landmark", "", "", "", ""],
    remap: map => { [...pa().waypoints, ...pa().airports].forEach(w => { if (w[3] >= 0) w[3] = map(w[3]); }); },
    note: "Landmark cards. To add a photo, upload it to the img folder on GitHub, then type its path here.",
    fields: [
      { k: 0, label: "Name", type: "text" }, { k: 1, label: "What it is", type: "area" }, { k: 2, label: "Why it matters", type: "area" },
      { k: 3, label: "Photo (optional)", type: "text", help: "e.g. img/lm-zoo-dam.jpg" }, { k: 4, label: "Google Earth search", type: "text", help: "What the 3D view link searches for." }
    ] });
  const lmOpts = () => [[-1, "None"], ...pa().landmarks.map((l, i) => [i, l[0]])];
  const pt = (extra) => [
    { k: 0, label: "Label", type: "text" },
    { k: 1, label: "Latitude", type: "num", half: true }, { k: 2, label: "Longitude", type: "num", half: true, help: "West is negative, e.g. -83.0752" },
    { k: 3, label: "Landmark card shown when tapped", type: "select", opts: lmOpts },
    { k: 4, label: "Label side", type: "select", opts: () => ["right", "left", "top", "bottom"].map(x => [x, x]) }, ...extra];
  out.push({ group: G, id: "pa/wp", label: "Waypoints on the map", path: PA, kind: "list", arr: () => pa().waypoints,
    sum: w => w[0], sub: w => `${w[1]}, ${w[2]}`, blank: () => ["New waypoint", 40.2, -83.1, -1, "right"], fields: pt([]) });
  out.push({ group: G, id: "pa/ap", label: "Airports on the map", path: PA, kind: "list", arr: () => pa().airports,
    sum: w => w[0], sub: w => `${w[1]}, ${w[2]}`, blank: () => ["KXXX", 40.2, -83.1, -1, "right", ""], fields: pt([{ k: 5, label: "Note", type: "area" }]) });
  out.push({ group: G, id: "pa/fq", label: "Frequencies", path: PA, kind: "list", arr: () => pa().freqs,
    sum: x => x[0], sub: x => x[1], blank: () => ["New frequency", ""], fields: [{ k: 0, label: "Name", type: "text" }, { k: 1, label: "Frequency", type: "text" }] });
  out.push({ group: G, id: "pa/rules", label: "Rules and map labels", path: PA, kind: "form", obj: () => pa(),
    fields: [
      { k: "rules", label: "Practice area rules, one per line", type: "lines", tall: true },
      { k: "major", label: "Waypoint labels that stay visible when zoomed out, one per line", type: "lines", help: "Must match a waypoint label exactly." }
    ] });
  out.push({ group: G, id: "pa/drill", label: "Decision drill", path: PA, kind: "list", arr: () => pa().drill,
    sum: q => q.q, blank: () => ({ q: "", o: ["", "", "", ""], a: 0, e: "" }),
    fields: [{ k: "q", label: "Scenario", type: "area" }, { k: "o", label: "Options (pick the correct one)", type: "choices" }, { k: "e", label: "Explanation", type: "area" }] });
  out.push({ group: G, id: "pa/maps", label: "Map images", path: PA, kind: "list", arr: () => pa().maps,
    sum: m => m.k, sub: m => m.live ? "interactive" : m.src, blank: () => ({ k: "New map", src: "img/", alt: "", cap: "" }),
    fields: [
      { k: "k", label: "Button label", type: "text" }, { k: "live", label: "This is the interactive map (image fields are ignored)", type: "bool" },
      { k: "src", label: "Image", type: "text", help: "Upload to the img folder on GitHub first." }, { k: "alt", label: "Description for screen readers", type: "text" },
      { k: "cap", label: "Caption", type: "area" }
    ] });

  const ra = () => FILES[RA].data, R = "Rare Air";
  out.push({ group: R, id: "ra/packs", label: "Packs", path: RA, kind: "list", arr: () => ra(),
    note: "Each pack is a topic. Every flight draws 10 random prompts from a pack (or from all packs for Take off).",
    sum: f => f.n, sub: f => `${f.P.length} prompts`, blank: () => ({ id: "pack" + (ra().length + 1), n: "New pack", s: "", P: [] }),
    beforeDelete: f => f.P.length ? `Delete the "${f.n}" pack and its ${f.P.length} prompts?` : null,
    fields: [{ k: "n", label: "Name", type: "text", nav: true }, { k: "s", label: "Topics line", type: "text" }, { k: "id", label: "Id", type: "text", help: "Short, no spaces. Best scores are saved under it." }] });
  ra().forEach((pk, i) => out.push({ group: R, id: `ra/${i}`, label: pk.n, path: RA, kind: "list", arr: () => ra()[i].P,
    note: `Prompts in the ${pk.n} pack. Tier 1 answers are the obvious ones; tier 5 the rarest. Aliases are other ways to type an answer.`,
    sum: p => p.q, sub: p => `${p.a.length} answers`, blank: () => ({ q: "", h: "", a: [[1, "", ""]], w: "", r: "" }),
    fields: [
      { k: "q", label: "Prompt", type: "area" }, { k: "h", label: "Hint", type: "text" },
      { k: "a", label: "Accepted answers", type: "answers" },
      { k: "w", label: "Explanation shown after the prompt", type: "area" }, { k: "r", label: "Reference", type: "text", help: "e.g. 14 CFR 91.205; AIM 4-1-20" }
    ] }));
  return out;
}

function setQuizType(q, t) {
  q.t = t;
  if (t === "mc") { if (!Array.isArray(q.o)) q.o = ["", "", "", ""]; if (typeof q.a !== "number") q.a = 0; delete q.k; }
  if (t === "fill") { q.a = Array.isArray(q.a) ? q.a : []; delete q.o; delete q.k; }
  if (t === "frq") { if (!Array.isArray(q.k)) q.k = []; delete q.o; delete q.a; }
  // keep key order tidy: t d q o a k e
  const order = ["t", "d", "q", "o", "a", "k", "e"], copy = { ...q };
  Object.keys(q).forEach(k => delete q[k]);
  order.forEach(k => { if (copy[k] !== undefined) q[k] = copy[k]; });
  Object.keys(copy).forEach(k => { if (!(k in q)) q[k] = copy[k]; });
}

function courseContentField(c, box, ctx) {
  const f = FILES[cpath(c.id)];
  if (c.content && f) { box.innerHTML = `<div class="help">Loaded from <code>${esc(f.path)}</code>${f.isNew ? " (new, not published yet)" : ""}. Edit it under <b>${esc(c.id)} ${esc(c.n)}</b> in the sidebar.</div>`; return; }
  box.innerHTML = `<div class="help">No study content yet, so it shows "In progress".</div><button type="button" class="btn sm" style="margin-top:6px">Create study content for this course</button>`;
  box.querySelector("button").onclick = () => {
    const id = String(c.id || "").trim();
    if (!/^[A-Za-z0-9-]+$/.test(id)) { alert("Give the course a code first (letters and numbers only)."); return; }
    if (FILES[cpath(id)]) { alert("A content file for that code already exists."); return; }
    FILES[cpath(id)] = { path: cpath(id), depth: 2, text: "", sha: null, isNew: true, dirty: true,
      prefix: `// AVN ${id} ${c.n}. Edit with the site editor (edit.html).\n// Cards are matched to saved progress by position: add new cards at the END; a deleted card stays as null.\n(window.OSU=window.OSU||{})["${id}"]=`,
      data: { sub: "", mnote: "Say the next step out loud, then tap to check.", knote: "", events: [], targets: [{ id: "all", n: `Everything in ${id}`, k: "All cards, questions and maneuvers", ev: -1, d: "ALL", m: "all" }], useMan: [], manPatch: {}, cards: [], quiz: [], man: [] } };
    c.content = true; touch(cpath(id), true); ctx.changed(); buildNav(); go(`${id}/ov`);
  };
}

// ---------- form controls ----------
function renderForm(box, item, fields, ctx) {
  box.innerHTML = "";
  let half = null;
  for (const fd of fields) {
    if (fd.when && !fd.when(item)) continue;
    const w = el(`<div class="fld"></div>`);
    const id = "f" + Math.random().toString(36).slice(2, 8);
    const lab = fd.type === "bool" ? null : el(`<label for="${id}">${esc(fd.label)}</label>`);
    if (lab) w.append(lab);
    const set = v => { if (fd.set) fd.set(item, v); else item[fd.k] = v; ctx.changed(); if (fd.rerender) renderForm(box, item, fields, ctx); if (fd.nav) buildNav(); };
    const v = item[fd.k];
    const ro = fd.ro && fd.ro(item);
    switch (fd.type) {
      case "text": case "num": {
        const inp = el(`<input id="${id}" ${fd.type === "num" ? 'type="number" step="any"' : ""} ${ro ? "readonly" : ""}>`);
        inp.value = v == null ? "" : v;
        if (fd.list) { const dl = "dl" + id; inp.setAttribute("list", dl); w.append(el(`<datalist id="${dl}">${fd.list().map(x => `<option value="${esc(x)}">`).join("")}</datalist>`)); }
        let before = inp.value;
        inp.onfocus = () => { before = inp.value; };
        inp.oninput = () => { if (fd.type === "num") { const n = parseFloat(inp.value); if (!isNaN(n)) set(n); } else set(inp.value); };
        inp.onchange = () => { if (fd.rename) { fd.rename(before, inp.value); before = inp.value; } };
        w.append(inp); break;
      }
      case "area": case "html": {
        const ta = el(`<textarea id="${id}" rows="${fd.type === "html" ? 3 : 2}"></textarea>`); ta.value = v == null ? "" : v;
        w.append(ta); autosize(ta);
        let pv = null; if (fd.type === "html") { pv = el(`<div class="prev"></div>`); pv.innerHTML = ta.value || "<span class='muted'>Preview</span>"; w.append(pv); }
        ta.oninput = () => { autosize(ta); set(ta.value); if (pv) pv.innerHTML = ta.value; };
        break;
      }
      case "lines": case "pairs": {
        const arr = Array.isArray(v) ? v : [];
        const ta = el(`<textarea id="${id}" rows="${fd.tall ? 8 : 3}"></textarea>`);
        ta.value = fd.type === "pairs" ? arr.map(p => p.join(" | ")).join("\n") : arr.join("\n");
        w.append(ta); autosize(ta);
        ta.oninput = () => {
          autosize(ta);
          const ls = ta.value.split("\n").map(s => s.trim()).filter(Boolean);
          set(fd.type === "pairs" ? ls.map(l => { const i = l.indexOf("|"); return i < 0 ? [l, ""] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }) : ls);
        };
        break;
      }
      case "select": {
        const opts = fd.opts(item);
        const s = el(`<select id="${id}">${opts.map(([val, l], i) => `<option value="${i}">${esc(l)}</option>`).join("")}</select>`);
        let idx = opts.findIndex(o => o[0] === v); if (idx < 0) { s.append(el(`<option value="-9">${esc(v)} (unknown)</option>`)); s.value = "-9"; } else s.value = String(idx);
        s.onchange = () => { if (s.value !== "-9") set(opts[+s.value][0]); };
        w.append(s); break;
      }
      case "bool": {
        const l = el(`<label class="checks"><label><input type="checkbox" id="${id}"> ${esc(fd.label)}</label></label>`);
        const cb = l.querySelector("input"); cb.checked = !!v;
        cb.onchange = () => { if (cb.checked) set(1); else { delete item[fd.k]; ctx.changed(); } };
        w.append(l); break;
      }
      case "checks": {
        const box2 = el(`<div class="checks"></div>`);
        const draw = () => {
          const cur = item[fd.k], isAll = fd.all && cur === fd.all, arr = Array.isArray(cur) ? cur : [];
          const opts = fd.opts(), stale = arr.filter(x => !opts.includes(x));
          box2.innerHTML = (fd.all ? `<label><input type="checkbox" data-all ${isAll ? "checked" : ""}> <b>${esc(fd.allLabel)}</b></label>` : "") +
            [...opts, ...stale].map((o, i) => `<label class="${stale.includes(o) ? "stale" : ""}" title="${stale.includes(o) ? "Not found in this course" : ""}"><input type="checkbox" data-i="${i}" ${isAll || arr.includes(o) ? "checked" : ""} ${isAll ? "disabled" : ""}> ${esc(o)}${stale.includes(o) ? " (missing)" : ""}</label>`).join("");
          box2.onchange = e => {
            const t = e.target;
            if (t.hasAttribute("data-all")) { item[fd.k] = t.checked ? fd.all : [...opts]; }
            else { const all = [...opts, ...stale]; item[fd.k] = [...box2.querySelectorAll("input[data-i]")].filter(x => x.checked).map(x => all[+x.dataset.i]); }
            ctx.changed(); draw();
          };
        };
        draw(); w.append(box2); break;
      }
      case "choices": {
        if (!Array.isArray(item.o)) item.o = [];
        const box2 = el(`<div class="opts"></div>`), name = "r" + id;
        const draw = () => {
          box2.innerHTML = item.o.map((o, i) => `<div class="opt"><input type="radio" name="${name}" value="${i}" ${item.a === i ? "checked" : ""} title="Correct answer"><input data-i="${i}" value="${esc(o)}" placeholder="Option ${i + 1}"><button type="button" class="btn sm warn" data-x="${i}" title="Remove option">✕</button></div>`).join("") +
            `<div><button type="button" class="btn sm" data-add>+ Option</button> <span class="help">The selected circle marks the correct answer.</span></div>`;
        };
        box2.oninput = e => { const t = e.target; if (t.dataset.i != null) { item.o[+t.dataset.i] = t.value; ctx.changed(); } };
        box2.onchange = e => { if (e.target.type === "radio") { item.a = +e.target.value; ctx.changed(); } };
        box2.onclick = e => {
          const t = e.target.closest("button"); if (!t) return;
          if (t.hasAttribute("data-add")) item.o.push("");
          else { const i = +t.dataset.x; item.o.splice(i, 1); if (item.a === i) item.a = 0; else if (item.a > i) item.a--; }
          ctx.changed(); draw();
        };
        draw(); w.append(box2); break;
      }
      case "answers": {
        if (!Array.isArray(item.a)) item.a = [];
        const box2 = el(`<div class="opts"></div>`);
        const draw = () => {
          box2.innerHTML = `<div class="ans h"><span>Rarity tier</span><span>Answer as shown</span><span>Also accept (comma separated)</span><span></span></div>` +
            item.a.map((x, i) => `<div class="ans"><select data-i="${i}" data-c="0">${TIERS.slice(1).map((t, j) => `<option value="${j + 1}" ${x[0] === j + 1 ? "selected" : ""}>${esc(t)}</option>`).join("")}</select><input data-i="${i}" data-c="1" value="${esc(x[1])}"><input data-i="${i}" data-c="2" value="${esc(x[2] || "")}"><button type="button" class="btn sm warn" data-x="${i}" title="Remove answer">✕</button></div>`).join("") +
            `<div><button type="button" class="btn sm" data-add>+ Answer</button> <span class="help">${item.a.length} answers. Matching already forgives typos, case and acronyms built from the answer.</span></div>`;
        };
        const upd = e => { const t = e.target; if (t.dataset.i == null) return; const r = item.a[+t.dataset.i], c = +t.dataset.c; r[c] = c === 0 ? +t.value : t.value; ctx.changed(); };
        box2.oninput = upd; box2.onchange = upd;
        box2.onclick = e => {
          const t = e.target.closest("button"); if (!t) return;
          if (t.hasAttribute("data-add")) { item.a.push([3, "", ""]); ctx.changed(); draw(); box2.querySelectorAll('input[data-c="1"]')[item.a.length - 1].focus(); }
          else { item.a.splice(+t.dataset.x, 1); ctx.changed(); draw(); }
        };
        draw(); w.append(box2); break;
      }
      case "json": {
        const ta = el(`<textarea id="${id}" rows="3" spellcheck="false" style="font-family:ui-monospace,monospace;font-size:.82rem"></textarea>`);
        ta.value = JSON.stringify(v == null ? {} : v, null, 1); w.append(ta); autosize(ta);
        ta.oninput = () => { autosize(ta); try { const x = JSON.parse(ta.value); ta.classList.remove("bad"); set(x); } catch (e) { ta.classList.add("bad"); } };
        break;
      }
      case "custom": { const b = el(`<div></div>`); fd.render(item, b, ctx); w.append(b); break; }
    }
    if (fd.help) w.append(el(`<div class="help">${esc(fd.help)}</div>`));
    if (fd.half) { if (!half) { half = el(`<div class="grid2"></div>`); box.append(half); } half.append(w); if (half.children.length === 2) half = null; }
    else { half = null; box.append(w); }
  }
}
function autosize(ta) { requestAnimationFrame(() => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight + 2, 520) + "px"; }); }

// ---------- list and form pages ----------
let V = [], cur = null, openIdx = -1, query = "";
function go(id) { location.hash = "#" + id; }
function route() {
  V = views();
  const id = decodeURIComponent(location.hash.slice(1)) || V[0].id;
  cur = V.find(v => v.id === id) || V[0];
  [...$("#nav").querySelectorAll("a")].forEach(a => a.classList.toggle("on", a.dataset.v === cur.id));
  openIdx = -1; query = "";
  draw();
}
function draw() {
  const m = $("#main"), v = cur;
  refreshRow = () => {};
  m.innerHTML = `<h1>${esc(v.group === "Site" ? "" : v.group + " · ")}${esc(v.label)}</h1>${v.note ? `<p class="note">${esc(v.note)}</p>` : ""}`;
  const ctx = { changed: () => { touch(v.path); refreshRow(); } };
  if (v.kind === "form") { const box = el(`<div class="ed" style="border:0;padding:0"></div>`); m.append(box); renderForm(box, v.obj(), v.fields, ctx); return; }
  const arr = v.arr();
  const tools = el(`<div class="tools"><input type="search" placeholder="Search ${esc(v.label.toLowerCase())}" value="${esc(query)}"><button type="button" class="btn pri">+ Add</button><span class="muted" id="ct"></span></div>`);
  m.append(tools);
  const ol = el(`<ol class="items"></ol>`); m.append(ol);
  const s = tools.querySelector("input");
  s.oninput = () => { query = s.value; drawRows(); };
  tools.querySelector("button").onclick = () => {
    const it = v.blank(); arr.push(it); touch(v.path); query = ""; s.value = ""; openIdx = arr.length - 1; drawRows();
    const li = ol.querySelector(`li[data-i="${openIdx}"]`); if (li) { li.scrollIntoView({ block: "center" }); const f = li.querySelector("input,textarea"); if (f) f.focus(); }
  };
  function rowHTML(it, i) { return `<span class="n">${v.cards ? "#" + (i + 1) : i + 1}</span><span class="s">${esc(v.sum(it) || "(empty)")}</span><span class="sub">${esc(v.sub ? v.sub(it) || "" : "")}</span>`; }
  function drawRows() {
    const q = query.toLowerCase();
    const list = arr.map((it, i) => [it, i]).filter(([it]) => it != null && (!q || JSON.stringify(it).toLowerCase().includes(q)));
    $("#ct").textContent = `${list.length}${q ? " found" : ""}`;
    ol.innerHTML = list.map(([it, i]) => `<li data-i="${i}" class="${i === openIdx ? "open" : ""}"><button type="button" class="row">${rowHTML(it, i)}</button></li>`).join("");
    if (openIdx >= 0) { const li = ol.querySelector(`li[data-i="${openIdx}"]`); if (li) openEditor(li, openIdx); }
  }
  refreshRow = () => { if (openIdx < 0) return; const li = ol.querySelector(`li[data-i="${openIdx}"]`); if (li && arr[openIdx] != null) li.querySelector(".row").innerHTML = rowHTML(arr[openIdx], openIdx); };
  ol.onclick = e => {
    const r = e.target.closest(".row"); if (!r) return;
    const i = +r.parentNode.dataset.i;
    openIdx = openIdx === i ? -1 : i; drawRows();
  };
  function openEditor(li, i) {
    const box = el(`<div class="ed"></div>`); li.append(box);
    const form = el(`<div></div>`); box.append(form);
    renderForm(form, arr[i], v.fields, ctx);
    const acts = el(`<div class="acts"></div>`);
    const b = (t, fn, cls = "") => { const x = el(`<button type="button" class="btn sm ${cls}">${t}</button>`); x.onclick = fn; acts.append(x); return x; };
    const move = d => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; if (v.remap) v.remap(k => k === i ? j : k === j ? i : k); touch(v.path); openIdx = j; drawRows(); if (v.id === "ra/packs") buildNav(); };
    if (!v.cards) { b("Move up", () => move(-1)).disabled = i === 0; b("Move down", () => move(1)).disabled = i === arr.length - 1; }
    b("Duplicate", () => { const c = JSON.parse(JSON.stringify(arr[i])); if (v.cards) { arr.push(c); openIdx = arr.length - 1; } else { arr.splice(i + 1, 0, c); if (v.remap) v.remap(k => k > i ? k + 1 : k); openIdx = i + 1; } touch(v.path); drawRows(); if (v.id === "ra/packs") buildNav(); });
    b("Edit as JSON", () => jsonEdit(arr, i, v, drawRows));
    b("Close", () => { openIdx = -1; drawRows(); });
    const sp = el(`<span class="grow"></span>`); acts.append(sp);
    b("Delete", () => {
      const msg = (v.beforeDelete && v.beforeDelete(arr[i])) || `Delete "${(v.sum(arr[i]) || "this item").slice(0, 80)}"?`;
      if (!confirm(msg + "\n\nNothing is published until you press Review and publish.")) return;
      if (v.cards) arr[i] = null; else { arr.splice(i, 1); if (v.remap) v.remap(k => k === i ? -1 : k > i ? k - 1 : k); }
      if (v.id === "pa/lm") { /* waypoint links already remapped */ }
      touch(v.path); openIdx = -1; drawRows(); if (v.id === "ra/packs") { buildNav(); }
    }, "warn");
    box.append(acts);
  }
  drawRows();
}
let refreshRow = () => {};

function jsonEdit(arr, i, v, after) {
  dialog(`<h2>Edit as JSON</h2><p class="help">For anything the form doesn't cover. Must stay valid JSON.</p><textarea id="jx" rows="14" spellcheck="false" style="font-family:ui-monospace,monospace;font-size:.82rem"></textarea><div class="msg err" id="jerr"></div><div class="frow"><button class="btn" value="cancel">Cancel</button><button class="btn pri" type="button" id="jok">Apply</button></div>`);
  const ta = $("#jx"); ta.value = JSON.stringify(arr[i], null, 2);
  $("#jok").onclick = () => { try { arr[i] = JSON.parse(ta.value); touch(v.path); $("#dlg").close(); after(); } catch (e) { $("#jerr").textContent = e.message; } };
}

// ---------- nav ----------
function buildNav() {
  V = views();
  const groups = [...new Set(V.map(v => v.group))];
  const openG = LS.get("osuedit.navopen", null);
  $("#nav").innerHTML = groups.map(g => {
    const vs = V.filter(v => v.group === g);
    const isOpen = openG ? openG.includes(g) : (g === "Site" || g.startsWith("2501"));
    return `<details ${isOpen || (cur && cur.group === g) ? "open" : ""} data-g="${esc(g)}"><summary>${esc(g)} <span class="dot" data-p="${esc(vs[0].path)}"></span></summary>${vs.map(v => {
      const n = v.count ? v.count() : v.kind === "list" ? v.arr().filter(x => x != null).length : "";
      return `<a href="#${esc(v.id)}" data-v="${esc(v.id)}" class="${cur && cur.id === v.id ? "on" : ""}"><span>${esc(v.label)}</span><span class="ct">${n}</span></a>`;
    }).join("")}</details>`;
  }).join("");
  $("#nav").ontoggle = null;
  $("#nav").querySelectorAll("details").forEach(d => d.addEventListener("toggle", () => LS.set("osuedit.navopen", [...$("#nav").querySelectorAll("details[open]")].map(x => x.dataset.g))));
  markNav();
}
function navCounts() {
  V = views();
  $("#nav").querySelectorAll("a[data-v]").forEach(a => { const v = V.find(x => x.id === a.dataset.v); if (!v) return; const n = v.count ? v.count() : v.kind === "list" ? v.arr().filter(x => x != null).length : ""; a.querySelector(".ct").textContent = n; a.querySelector("span").textContent = v.label; });
  markNav();
}
function markNav() { $("#nav").querySelectorAll(".dot").forEach(d => { const f = FILES[d.dataset.p]; d.textContent = f && f.dirty ? "●" : ""; d.title = f && f.dirty ? "Unpublished changes" : ""; }); }
function updatePub() { const n = dirtyFiles().length; $("#pubbtn").textContent = n ? `Review and publish (${n} file${n > 1 ? "s" : ""})` : "Review and publish"; }

// ---------- validation ----------
function validate(f) {
  const E = [], W = [], d = f.data, mcCheck = (q, where) => {
    if (!Array.isArray(q.o) || q.o.length < 2) E.push(`${where}: needs at least 2 options.`);
    else { if (!(q.a >= 0 && q.a < q.o.length)) E.push(`${where}: pick the correct option.`); if (q.o.some(o => !String(o).trim())) W.push(`${where}: has an empty option.`); }
  };
  const short = s => `"${String(s || "").slice(0, 50)}${String(s || "").length > 50 ? "…" : ""}"`;
  if (f.path === SITE) {
    const u = (d.report || {}).form || "";
    if (u && !(/docs\.google\.com\/forms\/.+entry\.\d+=ITEM/.test(u) && /entry\.\d+=NOTE/.test(u))) W.push("The report form link needs ITEM and NOTE typed as the pre-filled answers; until then the Report buttons stay hidden.");
  } else if (f.path === LIST) {
    const ids = d.map(c => String(c.id).trim());
    ids.forEach((id, i) => { if (!id) E.push(`Course ${i + 1} has no code.`); else if (ids.indexOf(id) !== i) E.push(`Course code ${id} is used twice.`); });
  } else if (f.path.startsWith("courses/")) {
    const tid = d.targets.map(t => t.id);
    d.targets.forEach((t, i) => { if (!t.id) E.push(`Target ${short(t.n)} needs a link id.`); else if (tid.indexOf(t.id) !== i) E.push(`Target link id "${t.id}" is used twice.`); if (t.ev >= d.events.length) E.push(`Target ${short(t.n)} points to a missing check event.`); });
    d.cards.forEach((c, i) => { if (c && (!String(c[1]).trim() || !String(c[2]).trim())) W.push(`Card #${i + 1} has an empty question or answer.`); });
    d.quiz.forEach((q, i) => {
      const w = `Quiz ${i + 1} ${short(q.q)}`;
      if (!String(q.q || "").trim()) E.push(`Quiz ${i + 1}: the question is empty.`);
      if (q.t === "mc") mcCheck(q, w);
      else if (q.t === "fill") { if (!Array.isArray(q.a) || !q.a.length) E.push(`${w}: add at least one accepted answer.`); }
      else if (q.t === "frq") { if (!Array.isArray(q.k) || !q.k.length) E.push(`${w}: add at least one key point.`); }
      else E.push(`${w}: unknown type.`);
    });
    const names = [...(d.useMan || []), ...d.man.map(m => m.n)];
    names.forEach((n, i) => { if (names.indexOf(n) !== i) E.push(`Two maneuvers are named "${n}".`); });
    (d.useMan || []).forEach(n => { if (!sharedMan().some(m => m.n === n)) W.push(`Borrowed maneuver "${n}" isn't in 2501 any more.`); });
  } else if (f.path === RA) {
    const ids = d.map(p => p.id);
    d.forEach((pk, i) => {
      if (!pk.id) E.push(`Pack ${short(pk.n)} needs an id.`); else if (ids.indexOf(pk.id) !== i) E.push(`Pack id "${pk.id}" is used twice.`);
      pk.P.forEach((p, j) => {
        const w = `${pk.n} prompt ${j + 1}`;
        if (!String(p.q || "").trim()) E.push(`${w}: the prompt is empty.`);
        if (!p.a.length) E.push(`${w}: add at least one answer.`);
        p.a.forEach(a => { if (!(a[0] >= 1 && a[0] <= 5)) E.push(`${w}: tier must be 1 to 5.`); if (!String(a[1] || "").trim()) E.push(`${w}: an answer is blank.`); });
      });
      if (pk.P.length < 10) W.push(`Pack ${short(pk.n)} has ${pk.P.length} prompts; a flight draws 10, so it will be a short flight.`);
    });
  } else if (f.path === PA) {
    d.drill.forEach((q, i) => mcCheck(q, `Drill ${i + 1}`));
    [...d.waypoints, ...d.airports].forEach(w => { if (typeof w[1] !== "number" || typeof w[2] !== "number") E.push(`Map point ${short(w[0])} needs a latitude and longitude.`); });
  }
  return { E, W };
}

// ---------- publish ----------
function dialog(html) { $("#dlgbody").innerHTML = html; const d = $("#dlg"); if (!d.open) d.showModal(); }
const label = p => p === SITE ? "Site settings" : p === LIST ? "Course list" : p === PA ? "Practice area" : p === RA ? "Rare Air" : p.startsWith("courses/") ? `${p.slice(8, -3)} course content` : p;
function download(f) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([textOf(f)], { type: "text/javascript" }));
  a.download = f.path.split("/").pop(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function openPublish() {
  flushTouches();
  const fs = dirtyFiles();
  if (!fs.length) { dialog(`<h2>Nothing to publish</h2><p>You haven't changed anything since the last publish.</p><div class="frow"><button class="btn pri" value="ok">OK</button></div>`); return; }
  let bad = false;
  const cards = fs.map(f => { const { E, W } = validate(f); if (E.length) bad = true;
    return `<div class="filecard"><b>${esc(label(f.path))}</b> <span class="muted">${esc(f.path)}${f.isNew ? " · new file" : ""}</span>
    ${E.map(e => `<div class="e">✕ ${esc(e)}</div>`).join("")}${W.slice(0, 6).map(w => `<div class="w">! ${esc(w)}</div>`).join("")}${W.length > 6 ? `<div class="w">…and ${W.length - 6} more notes</div>` : ""}
    <div class="frow" style="justify-content:flex-start;margin-top:8px"><button type="button" class="btn sm" data-dl="${esc(f.path)}">Download file</button><button type="button" class="btn sm warn" data-undo="${esc(f.path)}">Discard these changes</button></div></div>`; }).join("");
  const conn = !!cfg.token;
  dialog(`<h2>Review and publish</h2><p class="help">${conn ? `Publishing commits to <b>${esc(cfg.owner)}/${esc(cfg.repo)}</b> (${esc(cfg.branch)}). The live site updates about a minute later.` : `Connect GitHub to publish from here (one-time setup). Or download the files and upload them on GitHub.`}</p>
    ${cards}${bad ? `<p class="msg err">Fix the items marked ✕ before publishing.</p>` : ""}
    <div class="fld"><label for="cmsg">What changed (commit message)</label><input id="cmsg" value="${esc("Edit " + fs.map(f => label(f.path)).join(", ") + " in the site editor")}"></div>
    <div class="msg" id="pmsg"></div>
    <div class="frow"><button class="btn" value="cancel">Close</button>${conn ? `<button type="button" class="btn pri" id="pgo" ${bad ? "disabled" : ""}>Publish</button>` : `<button type="button" class="btn pri" id="pconn">Connect GitHub</button>`}</div>`);
  $("#dlgbody").onclick = e => {
    const t = e.target;
    if (t.dataset.dl) download(FILES[t.dataset.dl]);
    if (t.dataset.undo && confirm(`Discard your unpublished changes to ${label(t.dataset.undo)}?`)) { discard(t.dataset.undo); openPublish(); }
  };
  if ($("#pconn")) $("#pconn").onclick = openSettings;
  if ($("#pgo")) $("#pgo").onclick = () => publish(fs);
}
function discard(path) {
  const f = FILES[path]; LS.del(DRAFT + path);
  if (f.isNew) { delete FILES[path]; const c = courseList().find(c => cpath(c.id) === path); if (c) { c.content = false; touch(LIST, true); } }
  else { f.data = F.parse(f.text).data; f.dirty = false; }
  updatePub(); buildNav(); route();
}
async function publish(fs) {
  const msg = $("#cmsg").value.trim() || "Edit site content";
  const out = $("#pmsg"); $("#pgo").disabled = true;
  // course content files first, so the course list never points to a file that isn't there yet
  fs.sort((a, b) => (a.path === LIST) - (b.path === LIST));
  for (const f of fs) {
    out.className = "msg"; out.textContent = `Publishing ${label(f.path)}…`;
    const text = textOf(f);
    try {
      const r = await api("PUT", `contents/${encPath(f.path)}`, { message: msg, content: b64enc(text), branch: cfg.branch, ...(f.sha ? { sha: f.sha } : {}) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        out.className = "msg err";
        out.innerHTML = r.status === 409 || r.status === 422 ? `${esc(label(f.path))} changed on GitHub since you opened the editor. Reload this page: your edits are kept as a draft and you can restore them.` :
          r.status === 401 ? "GitHub didn't accept the token. It may have expired: make a new one in GitHub connection." :
          r.status === 403 || r.status === 404 ? "The token can't write to this repository. Make sure it has <b>Contents: Read and write</b> for this repository." :
          `GitHub said ${r.status}: ${esc(j.message || "")}`;
        $("#pgo").disabled = false; return;
      }
      f.text = text; f.sha = j.content && j.content.sha; f.isNew = false; f.dirty = false; LS.del(DRAFT + f.path);
    } catch (e) { out.className = "msg err"; out.textContent = "Couldn't reach GitHub. Check your internet and try again."; $("#pgo").disabled = false; return; }
  }
  updatePub(); markNav();
  out.className = "msg ok"; out.textContent = "Published. The live site updates in about a minute (refresh it if you don't see the change).";
  $("#pgo").remove();
}

// ---------- settings ----------
const TOKEN_URL = "https://github.com/settings/personal-access-tokens/new?name=Study+site+editor&description=Lets+the+study+site+editor+save+content&expires_in=366&contents=write";
function openSettings() {
  dialog(`<h2>Connect GitHub</h2>
   <p>One-time setup on each device you edit from:</p>
   <ol><li>Open <a href="${TOKEN_URL}" target="_blank" rel="noopener">this GitHub page</a> (it pre-fills the token for you).</li>
   <li>Under <b>Repository access</b>, choose <b>Only select repositories</b> and pick <b>${esc(cfg.repo || "your study site repo")}</b>. Contents is already set to Read and write.</li>
   <li>Press <b>Generate token</b>, copy it, and paste it below.</li></ol>
   <div class="fld"><label for="stok">Token</label><input id="stok" type="password" autocomplete="off" placeholder="github_pat_…" value="${esc(cfg.token || "")}"></div>
   <div class="help">Saved only in this browser. Anyone with this token can change the repository, so don't share it.</div>
   <details style="margin-top:10px"><summary class="help">Repository settings</summary><div class="grid2"><div class="fld"><label for="sown">Owner</label><input id="sown" value="${esc(cfg.owner)}"></div><div class="fld"><label for="srep">Repository</label><input id="srep" value="${esc(cfg.repo)}"></div></div><div class="fld"><label for="sbr">Branch</label><input id="sbr" value="${esc(cfg.branch)}"></div></details>
   <div class="msg" id="smsg"></div>
   <div class="frow">${cfg.token ? `<button type="button" class="btn warn" id="sout">Disconnect</button>` : ""}<button class="btn" value="cancel">Cancel</button><button type="button" class="btn pri" id="sok">Connect</button></div>`);
  $("#sok").onclick = async () => {
    const old = { ...cfg };
    cfg.token = $("#stok").value.trim(); cfg.owner = $("#sown").value.trim(); cfg.repo = $("#srep").value.trim(); cfg.branch = $("#sbr").value.trim() || "main";
    const m = $("#smsg"); m.className = "msg"; m.textContent = "Checking…";
    try {
      const r = await api("GET", `contents/${LIST}?ref=${encodeURIComponent(cfg.branch)}`);
      if (!r.ok) { m.className = "msg err"; m.textContent = r.status === 401 ? "GitHub didn't accept that token." : r.status === 404 ? "Can't see that repository with this token. Check step 2." : `GitHub said ${r.status}.`; Object.assign(cfg, old); return; }
    } catch (e) { m.className = "msg err"; m.textContent = "Couldn't reach GitHub."; Object.assign(cfg, old); return; }
    flushTouches(); saveCfg(); m.className = "msg ok"; m.textContent = "Connected. Reloading the latest content…";
    setTimeout(() => location.reload(), 600);
  };
  if ($("#sout")) $("#sout").onclick = () => { flushTouches(); delete cfg.token; saveCfg(); location.reload(); };
}
function showConn() { const c = $("#conn"); if (cfg.token) { c.textContent = `Connected · ${cfg.owner}/${cfg.repo}`; c.className = "pill ok"; } else { c.textContent = "Not connected (can edit, can't publish yet)"; c.className = "pill"; } }

function showConflicts() {
  const b = $("#banner"); b.innerHTML = "";
  conflicts.forEach(p => {
    const row = el(`<div><span>You have unpublished edits to <b>${esc(label(p))}</b> from earlier, but the file has changed since. Restoring them replaces the newer version.</span><button type="button" class="btn sm">Restore my edits</button><button type="button" class="btn sm warn">Discard them</button></div>`);
    const [r, x] = row.querySelectorAll("button");
    r.onclick = () => { const d = LS.get(DRAFT + p); FILES[p].data = F.parse(d.text).data; touch(p, true); row.remove(); route(); };
    x.onclick = () => { LS.del(DRAFT + p); row.remove(); };
    b.append(row);
  });
}

// ---------- start ----------
$("#setbtn").onclick = openSettings;
$("#pubbtn").onclick = openPublish;
window.addEventListener("hashchange", route);
window.addEventListener("beforeunload", () => flushTouches());
(async () => {
  showConn();
  try {
    if (!await loadFile(LIST)) throw new Error("Couldn't load data/courses.js.");
    await Promise.all([...courseList().filter(c => c.content).map(c => loadFile(cpath(c.id))), loadFile(PA), loadFile(RA), loadFile(SITE)]);
    // drafts for brand-new course files whose course isn't marked yet
    await Promise.all(LS.keys(DRAFT + "courses/").map(k => k.slice(DRAFT.length)).filter(p => !FILES[p]).map(loadFile));
    for (const p of [PA, RA]) if (!FILES[p]) throw new Error(`Couldn't load ${p}.`);
  } catch (e) {
    $("#main").innerHTML = `<h1>Couldn't load the content</h1><p class="note">${esc(e.message)}</p><p class="note">If you opened this file straight from your computer, open it from the live site instead (…github.io/osu-2501-study-deck/edit.html).</p>`;
    return;
  }
  buildNav(); route(); updatePub(); showConflicts();
})();
})();
