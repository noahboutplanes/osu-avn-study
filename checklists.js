// 172S checklists tab: recall a checklist one line at a time, then check it. Content is in data/checklists.js.
// Three clean runs in a row marks a checklist as memorized. Progress is kept in localStorage.
(function () {
  const LISTS = window.CHECKLISTS || [], GOAL = 3, KEY = "osu.checklists.v1";
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let P = {}; try { P = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { P = {}; } // id -> clean runs in a row
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} };
  const lines = l => l.s.filter(x => Array.isArray(x));
  const isMem = l => l.box || lines(l).some(x => x[2]);
  const clean = l => Math.min(P[l.id] || 0, GOAL);

  let at = 0, shown = 0, missed = new Set(), hint = false, peeked = false, counted = false, before = 0;
  const reset = () => { shown = 0; missed = new Set(); hint = false; peeked = false; counted = false; };
  // On an emergency with memory items, only those have to be perfect. Everywhere else every line counts.
  const graded = l => { const mem = lines(l).map((x, i) => x[2] ? i : -1).filter(i => i >= 0); return mem.length ? mem : lines(l).map((x, i) => i); };
  function score(l) {
    if (peeked) return;
    if (!counted) { counted = true; before = P[l.id] || 0; }
    P[l.id] = graded(l).some(i => missed.has(i)) ? 0 : before + 1; save();
  }

  const status = l => clean(l) >= GOAL ? "✓" : clean(l) ? `${clean(l)}/${GOAL}` : "";
  function drawList() {
    const groups = [...new Set(LISTS.map(l => l.g))], mem = LISTS.filter(isMem);
    $("#cklist").innerHTML = groups.map(g => `<div class="grp">${esc(g)}</div>` + LISTS.map((l, i) => l.g === g ? `<button type="button" data-i="${i}" class="${i === at ? "on" : ""}" aria-current="${i === at}"><span>${esc(l.n)}${isMem(l) ? ' <span class="ckm" title="Has OSU or POH memory items">M</span>' : ""}</span><span class="dk${clean(l) >= GOAL ? " done" : ""}">${status(l)}</span></button>` : "").join("")).join("");
    $("#cksel").innerHTML = groups.map(g => `<optgroup label="${esc(g)}">` + LISTS.map((l, i) => l.g === g ? `<option value="${i}"${i === at ? " selected" : ""}>${esc(l.n)}${isMem(l) ? " (M)" : ""}${status(l) ? " " + status(l) : ""}</option>` : "").join("") + "</optgroup>").join("");
    $("#ckprog").textContent = `${mem.filter(l => clean(l) >= GOAL).length} of ${mem.length} memory checklists down, ${LISTS.filter(l => clean(l) >= GOAL).length} of ${LISTS.length} overall.`;
  }

  function result(l) {
    const all = lines(l), g = graded(l), bad = g.filter(i => missed.has(i)).length;
    if (peeked) return `<div class="fb"><b>That was a read-through.</b> Now start over and say it from memory.</div>`;
    const what = g.length < all.length ? "memory items" : "lines";
    const rest = g.length < all.length ? ` Whole checklist: ${all.length - missed.size} of ${all.length}.` : "";
    const n = clean(l);
    return `<div class="fb ${bad ? "no" : "ok"}"><b>${g.length - bad} of ${g.length} ${what} from memory.</b>${rest} ${bad ? "Run it again now. The count of clean runs starts over." : n >= GOAL ? "Memorized. Run it again before you fly." : `Clean run ${n} of ${GOAL}.`}</div>`;
  }

  function draw(focus) {
    const l = LISTS[at], all = lines(l), done = shown >= all.length; let k = -1;
    const rows = l.s.map(x => {
      if (!Array.isArray(x)) return `<li class="ph">${esc(x.slice(3))}</li>`;
      k++;
      const m = x[2] ? " mem" : "", tag = x[2] ? `<span class="cktag">${x[2] === 2 ? "POH bold" : "Memory"}</span>` : "";
      if (k >= shown) { const next = k === shown; return `<li class="hid${m}"><span class="ckl"><span class="cki">${next ? (hint ? esc(x[0]) : "What’s next?") : ""}</span>${tag}</span></li>`; }
      const miss = missed.has(k);
      return `<li class="${(k === shown - 1 && !done ? "now" : "") + m + (miss ? " miss" : "")}"><button type="button" class="ckl" data-k="${k}" aria-pressed="${miss}" title="Tap if you missed this line"><span class="cki">${esc(x[0])}</span><span class="cka">${esc(x[1])}</span>${tag}${miss ? '<span class="ckmiss">Missed</span>' : ""}</button></li>`;
    }).join("");
    const kind = l.box ? "OSU memory checklist: all of it must be memorized" : l.e ? (isMem(l) ? "Emergency: red lines must be memorized" : "Emergency: no memory items, know the flow") : "Normal: read from the checklist, know the flow";
    $("#ckbox").innerHTML = `<div class="mhead"><p class="ckkind${l.box || (l.e && isMem(l)) ? " must" : ""}">${kind}</p><h2>${esc(l.n)}</h2><p class="ref">${esc(l.r)}</p></div>
<div class="row ckctl">${done ? `<button type="button" class="btn pri" data-a="again">Run it again<kbd>Space</kbd></button>` : `<button type="button" class="btn pri" data-a="next">Show next line<kbd>Space</kbd></button><button type="button" class="btn" data-a="hint"${hint ? " disabled" : ""}>Hint<kbd>H</kbd></button>`}<button type="button" class="btn" data-a="miss"${shown ? "" : " disabled"}>Missed that<kbd>M</kbd></button>${done ? "" : `<button type="button" class="btn" data-a="all">Show all</button>`}<span class="ref">${shown} of ${all.length}</span></div>
<div aria-live="polite">${done ? result(l) : ""}</div><ol class="steps ckrows">${rows}</ol>${done && l.note ? `<p class="cknote"><b>Worth knowing.</b> ${esc(l.note)}</p>` : ""}${window.reportBtn ? window.reportBtn() : ""}`;
    drawList();
    if (focus) { const b = $(`#ckbox [data-a="${focus}"]:not(:disabled)`) || $("#ckbox .btn.pri"); b.focus({ preventScroll: true }); }
    // keep the line you're on in view on long checklists
    const h = $("#ckbox li.hid"), r = h && shown && h.getBoundingClientRect();
    if (r && r.bottom > innerHeight - 24) scrollBy({ top: r.bottom - innerHeight * 0.6 });
  }

  function act(a) {
    const l = LISTS[at], n = lines(l).length;
    if (a === "next" && shown < n) { if (hint) missed.add(shown); hint = false; shown++; if (shown === n) score(l); }
    else if (a === "hint" && shown < n) hint = true;
    else if (a === "miss" && shown) return toggle(shown - 1, a);
    else if (a === "all") { peeked = true; hint = false; shown = n; }
    else if (a === "again") reset();
    else return;
    draw(a === "hint" || a === "all" || a === "again" ? "" : a);
    if (a === "again" && $("#ckbox").getBoundingClientRect().top < 0) $("#ckbox").scrollIntoView({ block: "start" });
  }
  function toggle(k, focus) { missed.has(k) ? missed.delete(k) : missed.add(k); if (shown === lines(LISTS[at]).length) score(LISTS[at]); draw(focus); if (!focus) $(`#ckbox [data-k="${k}"]`).focus({ preventScroll: true }); }
  function open(i) { at = i; reset(); draw("next"); const t = $("#ckbox").getBoundingClientRect().top; if (t < 0 || t > innerHeight * 0.6) $("#ckbox").scrollIntoView({ block: "start" }); }
  // Like an instructor pulling the power: an emergency with memory items, weakest ones first.
  function surprise() {
    const c = LISTS.map((l, i) => i).filter(i => i !== at && LISTS[i].e && isMem(LISTS[i])), low = Math.min(...c.map(i => clean(LISTS[i]))), p = c.filter(i => clean(LISTS[i]) === low);
    open(p[Math.floor(Math.random() * p.length)]);
  }

  $("#cklist").onclick = e => { const b = e.target.closest("[data-i]"); if (b) open(+b.dataset.i); };
  $("#cksel").onchange = e => open(+e.target.value);
  $("#ckrand").onclick = surprise;
  $("#ckbox").onclick = e => {
    if (e.target.closest("[data-report]")) { const l = LISTS[at]; window.reportIssue(`172S checklist "${l.n}" (${l.r})`, lines(l).map(x => x[0] + ": " + x[1]).join(" / ")); return; }
    const a = e.target.closest("[data-a]"), k = e.target.closest("[data-k]"); if (a) act(a.dataset.a); else if (k) toggle(+k.dataset.k);
  };
  addEventListener("keydown", e => {
    if (!$("#v-checklists").classList.contains("on") || e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input,textarea,select")) return;
    if (document.querySelector("dialog[open]")) return;
    const key = e.key.toLowerCase();
    if (key === " " && !e.target.closest("button")) { e.preventDefault(); act(shown >= lines(LISTS[at]).length ? "again" : "next"); }
    if (key === "h") act("hint");
    if (key === "m") act("miss");
  });

  // #checklists opens the tab, #checklists-ID opens one checklist
  window.Checklists = { show(id) { const i = LISTS.findIndex(l => l.id === id); if (i >= 0 && i !== at) { at = i; reset(); } draw(); } };
})();
