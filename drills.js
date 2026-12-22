// Interactive drills for the study hub: fill-in tables, drag-and-drop (matching, sorting, the airspeed indicator,
// the cloud-clearance diagram) and put-in-order. Every drag also works by tapping: tap a chip, then tap where it goes.
// Drill data lives in each course file under "drills" (see README). Best scores are kept in localStorage.
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const BKEY = "osu.drills.v1";
  let BEST = {}; try { BEST = JSON.parse(localStorage.getItem(BKEY)) || {}; } catch (e) { BEST = {}; }
  const keep = (id, pct) => { if (!(BEST[id] >= pct)) { BEST[id] = pct; try { localStorage.setItem(BKEY, JSON.stringify(BEST)); } catch (e) {} } };

  // ---------- answer matching for typed answers ----------
  // Cell answers are "a|b|c". Numbers must match exactly (62 is not 162); words match if the key appears in what was typed,
  // so "NOTAMs for the route" counts for "notam". Units and punctuation are ignored.
  const UNITS = /(kias|knots|knot|kts|kt|fpm|feet|ft|statutemiles|statutemile|sm|nm|miles|mile|mi|calendarmonths|months|month|mo|days|day|hours|hour|hrs|hr|minutes|minute|min|seconds|sec|gallons|gal|quarts|qt|lb|lbs|degrees|deg|inches|in|percent|rpm|g|°c|°f|°)$/;
  function clean(s) {
    let x = String(s).toLowerCase().replace(/[−–—]/g, "-").replace(/[,\s'"’]/g, "").replace(/[()]/g, "");
    for (let i = 0; i < 3; i++) x = x.replace(UNITS, "") || x; // a unit typed on its own ("RPM") is the answer, not a unit
    return x;
  }
  const isNum = x => /^[-+]?\d+(\.\d+)?$/.test(x);
  const words = x => x.replace(/[^a-z0-9+\-./]/g, "");
  function accepts(spec, input) {
    const x = clean(input); if (!x) return false;
    return String(spec).split("|").some(alt => {
      const a = clean(alt);
      if (isNum(x) || isNum(a)) return isNum(x) && isNum(a) && parseFloat(x) === parseFloat(a) && (a[0] !== "-" || x[0] === "-") && (x[0] !== "-" || a[0] === "-");
      const wa = words(a), wx = words(x);
      return wa.length > 0 && (wx === wa || (wa.length >= 2 && wx.includes(wa)));
    });
  }
  const shown = spec => String(spec).split("|")[0];

  // ---------- pick-and-place (drag or tap) shared by match, sort, asi and cloud ----------
  // root contains .bank (chips) and [data-slot] targets. A slot with data-many holds several chips.
  function pickPlace(root, onChange) {
    let sel = null, drag = null;
    const bank = root.querySelector(".bank");
    const clear = () => { if (sel) sel.classList.remove("sel"); sel = null; root.classList.remove("picking"); };
    const put = (chip, slot) => {
      if (!slot) { bank.append(chip); }
      else {
        if (!slot.hasAttribute("data-many")) { const old = slot.querySelector(".dchip"); if (old && old !== chip) bank.append(old); }
        slot.append(chip);
      }
      root.querySelectorAll(".mark-ok,.mark-no").forEach(e => e.classList.remove("mark-ok", "mark-no"));
      root.querySelectorAll(".fix").forEach(e => e.remove());
      onChange && onChange();
    };
    const slotAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest("[data-slot]"); };
    root.addEventListener("pointerdown", e => {
      const chip = e.target.closest(".dchip"); if (!chip || root.classList.contains("locked")) return;
      drag = { chip, x: e.clientX, y: e.clientY, moved: false, ghost: null, id: e.pointerId };
    });
    root.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      if (!drag.moved) {
        drag.moved = true; clear();
        const r = drag.chip.getBoundingClientRect();
        const g = drag.chip.cloneNode(true); g.classList.add("ghost"); g.style.width = r.width + "px";
        document.body.append(g); drag.ghost = g; drag.chip.classList.add("lift");
        try { root.setPointerCapture(e.pointerId); } catch (err) {}
      }
      e.preventDefault();
      drag.ghost.style.left = e.clientX + "px"; drag.ghost.style.top = e.clientY + "px";
      root.querySelectorAll("[data-slot].over").forEach(s => s.classList.remove("over"));
      drag.ghost.style.display = "none"; const s = slotAt(e.clientX, e.clientY); drag.ghost.style.display = "";
      if (s) s.classList.add("over");
    });
    const end = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      root.querySelectorAll("[data-slot].over").forEach(s => s.classList.remove("over"));
      if (!d.moved) return; // a tap; the click handler below deals with it
      d.ghost.remove(); d.chip.classList.remove("lift");
      const s = slotAt(e.clientX, e.clientY);
      const overBank = (() => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.closest(".bank"); })();
      if (s) put(d.chip, s); else if (overBank) put(d.chip, null);
      d.chip.dataset.dragged = "1"; setTimeout(() => delete d.chip.dataset.dragged, 0);
    };
    root.addEventListener("pointerup", end);
    root.addEventListener("pointercancel", e => { if (drag && drag.ghost) { drag.ghost.remove(); drag.chip.classList.remove("lift"); } drag = null; });
    root.addEventListener("click", e => {
      if (root.classList.contains("locked")) return;
      const chip = e.target.closest(".dchip");
      if (chip && chip.dataset.dragged) return;
      if (chip) {
        if (sel === chip) { clear(); return; }
        const inSlot = chip.closest("[data-slot]");
        if (sel && inSlot) { const m = sel; clear(); put(m, inSlot); return; } // drop the picked chip where this one sits
        if (inSlot) { put(chip, null); return; } // tap a placed chip to send it back
        clear(); sel = chip; chip.classList.add("sel"); root.classList.add("picking"); return;
      }
      const slot = e.target.closest("[data-slot]");
      if (slot && sel) { const m = sel; clear(); put(m, slot); return; }
      if (e.target.closest(".bank") && sel) { const m = sel; clear(); put(m, null); }
    });
    root.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches(".dchip,[data-slot]")) { e.preventDefault(); e.target.click(); } });
  }
  const chipHTML = (label, key) => `<span class="dchip" role="button" tabindex="0" data-k="${esc(key)}">${esc(label)}</span>`;

  // ---------- the C172S-style airspeed indicator ----------
  const ANG = (v, lo, hi) => -150 + (v - lo) / (hi - lo) * 300; // degrees clockwise from 12 o'clock
  const P = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [180 + r * Math.cos(a), 180 + r * Math.sin(a)]; };
  function arcPath(a1, a2, r) { const [x1, y1] = P(a1, r), [x2, y2] = P(a2, r); return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 ${a2 - a1 > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`; }
  function asiSVG(dr, numbers) {
    const lo = dr.lo || 30, hi = dr.hi || 200, A = v => ANG(v, lo, hi);
    const col = { white: "#f3f4f5", green: "#3fae49", yellow: "#f2c218", red: "#e5312f", blue: "#4aa3ff" };
    let s = `<svg viewBox="-30 -30 420 420" aria-hidden="true" class="asi-svg"><circle cx="180" cy="180" r="134" fill="#111314" stroke="#5d6366" stroke-width="3"/>`;
    (dr.arcs || []).forEach(([a, b, c]) => {
      if (c === "red" || c === "blue") { const [x1, y1] = P(A(a), 96), [x2, y2] = P(A(a), 126); s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col[c]}" stroke-width="6"/>`; return; }
      const r = c === "white" ? 104 : 118, w = c === "white" ? 9 : 13;
      s += `<path d="${arcPath(A(a), A(b), r)}" fill="none" stroke="${col[c] || c}" stroke-width="${w}"/>`;
    });
    for (let v = lo; v <= hi; v += 5) { const big = v % 10 === 0; const [x1, y1] = P(A(v), big ? 112 : 120), [x2, y2] = P(A(v), 128); s += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#f3f4f5" stroke-width="${big ? 2.5 : 1.2}"/>`; }
    if (numbers) for (let v = Math.ceil(lo / 20) * 20; v <= hi; v += 20) { const [x, y] = P(A(v), 84); s += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="#f3f4f5" font-size="17" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="Source Sans 3, system-ui, sans-serif">${v}</text>`; }
    s += `<text x="180" y="132" fill="#a7b1b7" font-size="13" text-anchor="middle" font-family="Source Sans 3, system-ui, sans-serif" letter-spacing="1">AIRSPEED</text><text x="180" y="148" fill="#a7b1b7" font-size="12" text-anchor="middle" font-family="Source Sans 3, system-ui, sans-serif">KNOTS</text>`;
    (dr.marks || []).forEach(m => { const [x1, y1] = P(A(m.v), 134), [x2, y2] = P(m.at, 150); s += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#ff6b81" stroke-width="1.5" stroke-dasharray="3 3"/><circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="4" fill="#ff6b81"/>`; });
    const [nx, ny] = P(A(dr.needle || 95), 110);
    s += `<line x1="180" y1="180" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="#f3f4f5" stroke-width="4" stroke-linecap="round" opacity=".35"/><circle cx="180" cy="180" r="9" fill="#3f4443"/></svg>`;
    return s;
  }
  const slotPos = deg => { const [x, y] = P(deg, 162); return `left:${((x + 30) / 420 * 100).toFixed(2)}%;top:${((y + 30) / 420 * 100).toFixed(2)}%`; };

  // ---------- the cloud-clearance diagram ----------
  function cloudSVG() {
    return `<svg viewBox="0 0 420 300" aria-hidden="true" class="cloud-svg">
<path d="M150 165 q-30 0 -30 -24 q0 -22 26 -24 q6 -28 40 -28 q24 0 34 18 q8 -6 20 -5 q28 4 28 30 q24 2 24 18 q0 15 -22 15 z" fill="#4a504f" stroke="#a7b1b7" stroke-width="2"/>
<text x="205" y="138" fill="#d5d9db" font-size="15" font-weight="700" text-anchor="middle" font-family="Source Sans 3, system-ui, sans-serif">CLOUD</text>
<g stroke="#ff6b81" stroke-width="2" fill="none" stroke-dasharray="4 4"><line x1="205" y1="90" x2="205" y2="56"/><line x1="205" y1="167" x2="205" y2="206"/><line x1="294" y1="132" x2="326" y2="132"/></g>
<g fill="#ff6b81"><path d="M199 92 h12 l-6 -8 z"/><path d="M199 165 h12 l-6 8 z"/><path d="M296 126 v12 l-8 -6 z"/></g>
</svg>`;
  }

  // ---------- renderers ----------
  function head(dr, extra) {
    const kind = { grid: "Fill in the blanks", match: "Drag to match", sort: "Drag into groups", order: "Put in order", asi: "Drag onto the dial", asitype: "Type the speeds", cloud: "Drag onto the diagram" }[dr.t === "asi" && dr.mode === "type" ? "asitype" : dr.t];
    return `<div class="dhead"><p class="dkind">${kind}</p><h2>${esc(dr.n)}</h2><p class="dprompt">${esc(dr.p || "")}</p>${extra || ""}</div>`;
  }
  const foot = (dr, rep) => `<div class="dres" aria-live="polite"></div><div class="row dctl"><button class="btn pri" data-a="check">Check</button><button class="btn" data-a="show">Show answers</button><button class="btn" data-a="reset">Start over</button></div>${dr.r ? `<p class="ref dsrc">Source: ${esc(dr.r)}</p>` : ""}${rep || ""}`;

  function result(box, ok, total, id, note) {
    const pct = Math.round(100 * ok / Math.max(1, total)); if (id) keep(id, pct);
    box.querySelector(".dres").innerHTML = `<div class="fb ${ok === total ? "ok" : "no"}"><b>${ok === total ? "All correct." : `${ok} of ${total} right.`}</b> ${ok === total ? (note ? esc(note) : "Run it again tomorrow to lock it in.") : "Red ones are wrong. Fix them and check again, or press Show answers."}</div>`;
  }

  function renderGrid(box, dr, rep) {
    const cols = dr.cols || ["Answer"];
    let n = 0;
    const rows = dr.rows.map(r => `<tr><th scope="row">${esc(r[0])}${r[1] ? `<span class="dhint">${esc(r[1])}</span>` : ""}</th>${r.slice(2).map(c => {
      if (String(c).startsWith("=")) return `<td class="given">${esc(String(c).slice(1))}</td>`;
      return `<td><input type="text" autocomplete="off" spellcheck="false" data-ans="${esc(c)}" data-i="${n++}" aria-label="${esc(r[0])}"></td>`;
    }).join("")}</tr>`).join("");
    box.innerHTML = `<div class="drill">${head(dr)}<div class="scroll"><table class="dgrid${cols.length > 1 ? " multi" : ""}"><thead><tr><th>${esc(dr.c0 || "")}</th>${cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>${foot(dr, rep)}</div>`;
    const ins = [...box.querySelectorAll("input[data-ans]")];
    ins.forEach((inp, i) => inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if (ins[i + 1]) ins[i + 1].focus(); else check(); } }));
    ins.forEach(inp => inp.addEventListener("input", () => { inp.classList.remove("mark-ok", "mark-no"); const f = inp.parentNode.querySelector(".fix"); if (f) f.remove(); }));
    const check = () => { let ok = 0; ins.forEach(inp => { const good = accepts(inp.dataset.ans, inp.value); inp.classList.toggle("mark-ok", good); inp.classList.toggle("mark-no", !good); const f = inp.parentNode.querySelector(".fix"); if (f) f.remove(); if (good) ok++; }); result(box, ok, ins.length, dr.id, dr.done); };
    box.querySelector(".dctl").onclick = e => {
      const a = e.target.closest("[data-a]"); if (!a) return;
      if (a.dataset.a === "check") check();
      if (a.dataset.a === "show") ins.forEach(inp => { if (!accepts(inp.dataset.ans, inp.value) && !inp.parentNode.querySelector(".fix")) { inp.classList.add("mark-no"); inp.insertAdjacentHTML("afterend", `<span class="fix">${esc(shown(inp.dataset.ans))}</span>`); } });
      if (a.dataset.a === "reset") renderGrid(box, dr, rep);
    };
    if (ins[0] && !matchMedia("(pointer: coarse)").matches) ins[0].focus({ preventScroll: true });
  }

  function placeCheck(box, dr, rep, rerender, keyOf) {
    const root = box.querySelector(".pp");
    const slots = [...root.querySelectorAll("[data-slot]")];
    const total = () => dr.t === "sort" ? dr.items.length : slots.length;
    const check = () => {
      let ok = 0;
      root.querySelectorAll(".fix").forEach(f => f.remove());
      if (dr.t === "sort") root.querySelectorAll(".dchip").forEach(c => { const s = c.closest("[data-slot]"); const good = !!s && s.dataset.slot === c.dataset.k; c.classList.toggle("mark-ok", good); c.classList.toggle("mark-no", !good); if (good) ok++; });
      else slots.forEach(s => { const c = s.querySelector(".dchip"); const good = !!c && c.dataset.k === s.dataset.slot; s.classList.toggle("mark-ok", good); s.classList.toggle("mark-no", !good); if (good) ok++; });
      result(box, ok, total(), dr.id, dr.done);
    };
    const show = () => {
      if (dr.t === "sort") { root.querySelectorAll(".dchip").forEach(c => { const s = root.querySelector(`[data-slot="${c.dataset.k}"]`); if (c.closest("[data-slot]") !== s) { s.append(c); c.classList.add("mark-no"); } else c.classList.add("mark-ok"); }); return; }
      // Put the right chip in every slot; slots that were wrong stay outlined red so you can see what you missed.
      const bank = root.querySelector(".bank");
      slots.forEach(s => { const c = s.querySelector(".dchip"); if (c && c.dataset.k !== s.dataset.slot) bank.append(c); });
      slots.forEach(s => {
        if (s.querySelector(".dchip")) { s.classList.add("mark-ok"); return; }
        const c = [...bank.querySelectorAll(".dchip")].find(x => x.dataset.k === s.dataset.slot);
        s.classList.add("mark-no"); if (c) s.append(c); else s.insertAdjacentHTML("beforeend", `<span class="fix">${esc(keyOf(s.dataset.slot))}</span>`);
      });
      root.classList.add("locked");
    };
    pickPlace(root);
    box.querySelector(".dctl").onclick = e => { const a = e.target.closest("[data-a]"); if (!a) return; if (a.dataset.a === "check") check(); if (a.dataset.a === "show") show(); if (a.dataset.a === "reset") rerender(); };
  }

  function renderMatch(box, dr, rep) {
    const chips = shuffle(dr.pairs.map((p, i) => chipHTML(p[0], "m" + i)).concat((dr.extra || []).map((x, i) => chipHTML(x, "x" + i))));
    const rows = shuffle(dr.pairs.map((p, i) => `<div class="mrow"><div class="mdesc">${esc(p[1])}</div><div class="mslot" data-slot="m${i}" tabindex="0" aria-label="Drop here: ${esc(p[1])}"></div></div>`)).join("");
    box.innerHTML = `<div class="drill">${head(dr)}<div class="pp"><div class="bank" aria-label="Choices">${chips.join("")}</div><div class="mrows">${rows}</div></div>${foot(dr, rep)}</div>`;
    placeCheck(box, dr, rep, () => renderMatch(box, dr, rep), k => dr.pairs[+k.slice(1)][0]);
  }

  function renderSort(box, dr, rep) {
    const chips = shuffle(dr.items.map(([label, bin]) => chipHTML(label, "b" + bin)));
    box.innerHTML = `<div class="drill">${head(dr)}<div class="pp"><div class="bank" aria-label="Items to sort">${chips.join("")}</div><div class="bins" style="--n:${dr.bins.length}">${dr.bins.map((b, i) => `<div class="bin" data-slot="b${i}" data-many tabindex="0" aria-label="Group: ${esc(b)}"><div class="bint">${esc(b)}</div></div>`).join("")}</div></div>${foot(dr, rep)}</div>`;
    placeCheck(box, dr, rep, () => renderSort(box, dr, rep), k => k);
  }

  function renderAsi(box, dr, rep) {
    if (dr.mode === "type") {
      const ins = dr.marks.map((m, i) => `<label class="aslot type" style="${slotPos(m.at)}"><span>${esc(m.l)}</span><input type="text" inputmode="numeric" autocomplete="off" data-ans="${esc(m.a || m.v)}" aria-label="${esc(m.l)} in knots"></label>`).join("");
      box.innerHTML = `<div class="drill">${head(dr)}<div class="asi">${asiSVG(dr, false)}${ins}</div>${foot(dr, rep)}</div>`;
      const inputs = [...box.querySelectorAll(".asi input")];
      inputs.forEach((inp, i) => { inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if (inputs[i + 1]) inputs[i + 1].focus(); else box.querySelector('[data-a="check"]').click(); } }); inp.addEventListener("input", () => inp.classList.remove("mark-ok", "mark-no")); });
      box.querySelector(".dctl").onclick = e => {
        const a = e.target.closest("[data-a]"); if (!a) return;
        if (a.dataset.a === "check") { let ok = 0; inputs.forEach(inp => { const g = accepts(inp.dataset.ans, inp.value); inp.classList.toggle("mark-ok", g); inp.classList.toggle("mark-no", !g); if (g) ok++; }); result(box, ok, inputs.length, dr.id, dr.done); }
        if (a.dataset.a === "show") inputs.forEach(inp => { if (!accepts(inp.dataset.ans, inp.value)) { inp.value = shown(inp.dataset.ans); inp.classList.add("mark-no"); } });
        if (a.dataset.a === "reset") renderAsi(box, dr, rep);
      };
      return;
    }
    const chips = shuffle(dr.marks.map((m, i) => chipHTML(m.l, "k" + i)).concat((dr.extra || []).map((x, i) => chipHTML(x, "x" + i))));
    const slots = dr.marks.map((m, i) => `<div class="aslot" data-slot="k${i}" style="${slotPos(m.at)}" tabindex="0" aria-label="Drop zone at ${m.v} knots"></div>`).join("");
    box.innerHTML = `<div class="drill">${head(dr)}<div class="pp asi-wrap"><div class="asi">${asiSVG(dr, true)}${slots}</div><div class="bank" aria-label="V-speed labels">${chips.join("")}</div></div>${foot(dr, rep)}</div>`;
    placeCheck(box, dr, rep, () => renderAsi(box, dr, rep), k => dr.marks[+k.slice(1)].l);
  }

  function renderCloud(box, dr, rep) {
    const pos = { above: "left:48.8%;top:11%", below: "left:48.8%;top:80%", side: "left:86%;top:44%", vis: "left:17%;top:13%" };
    const cap = { above: "Above the cloud", below: "Below the cloud", side: "Horizontal", vis: "Flight visibility" };
    const slots = dr.slots.map(([k, a]) => `<div class="cslot" data-slot="${esc(a)}" style="${pos[k]}" tabindex="0" aria-label="${cap[k]}"><span class="ccap">${cap[k]}</span></div>`).join("");
    const chips = shuffle(dr.slots.map(([, a]) => chipHTML(a, a)).concat((dr.extra || []).map(x => chipHTML(x, "x:" + x))));
    box.innerHTML = `<div class="drill">${head(dr)}<div class="pp"><div class="cloud">${cloudSVG()}${slots}</div><div class="bank" aria-label="Distances">${chips.join("")}</div></div>${foot(dr, rep)}</div>`;
    placeCheck(box, dr, rep, () => renderCloud(box, dr, rep), k => k);
  }

  function renderOrder(box, dr, rep) {
    const items = dr.items.map((s, i) => ({ s, i }));
    let bank = shuffle(items.slice()); let seq = [];
    if (bank.every((x, k) => x.i === k) && bank.length > 1) bank.reverse();
    const draw = (marks) => {
      box.querySelector(".oseq").innerHTML = seq.length ? seq.map((x, k) => `<li><button type="button" class="ostep${marks ? (marks[k] ? " mark-ok" : " mark-no") : ""}" data-k="${k}"><span>${esc(x.s)}</span>${marks && !marks[k] ? `<span class="fix">Should be: ${esc(dr.items[k])}</span>` : ""}</button></li>`).join("") : `<li class="oempty">Tap the steps below in the order you'd do them.</li>`;
      box.querySelector(".obank").innerHTML = bank.map((x, k) => `<button type="button" class="dchip" data-b="${k}">${esc(x.s)}</button>`).join("") || `<span class="ref">All placed. Press Check.</span>`;
    };
    box.innerHTML = `<div class="drill">${head(dr)}<ol class="oseq"></ol><div class="obank bank" aria-label="Steps to place"></div>${foot(dr, rep)}</div>`;
    draw();
    box.querySelector(".obank").onclick = e => { const b = e.target.closest("[data-b]"); if (!b) return; seq.push(bank.splice(+b.dataset.b, 1)[0]); box.querySelector(".dres").innerHTML = ""; draw(); };
    box.querySelector(".oseq").onclick = e => { const b = e.target.closest("[data-k]"); if (!b) return; bank.push(...seq.splice(+b.dataset.k)); box.querySelector(".dres").innerHTML = ""; draw(); };
    box.querySelector(".dctl").onclick = e => {
      const a = e.target.closest("[data-a]"); if (!a) return;
      if (a.dataset.a === "check") { if (bank.length) { box.querySelector(".dres").innerHTML = `<div class="fb no"><b>Not done yet.</b> Place all ${dr.items.length} steps first.</div>`; return; } const marks = seq.map((x, k) => x.i === k); draw(marks); result(box, marks.filter(Boolean).length, marks.length, dr.id, dr.done); }
      if (a.dataset.a === "show") { seq = items.slice(); bank = []; draw(seq.map(() => true)); }
      if (a.dataset.a === "reset") renderOrder(box, dr, rep);
    };
  }

  function render(box, dr, rep) {
    ({ grid: renderGrid, match: renderMatch, sort: renderSort, asi: renderAsi, cloud: renderCloud, order: renderOrder }[dr.t] || renderGrid)(box, dr, rep);
  }
  const kindName = dr => ({ grid: "Fill in", match: "Match", sort: "Sort", order: "Order", asi: dr.mode === "type" ? "Fill in" : "Drag", cloud: "Drag" }[dr.t] || "");
  window.Drills = { render, best: id => BEST[id], kindName, accepts };
})();
