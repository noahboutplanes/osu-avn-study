// "Report an issue" for the study hub and Rare Air. Reports go to the site owner's Google Form,
// set in data/site.js (report.form) with the site editor. No account is needed to send one.
// The form link is a Google Forms "pre-filled link" where the first answer was typed as ITEM and the second as NOTE.
(() => {
  const cfg = () => ((window.SITE || {}).report || {});
  const ready = () => /docs\.google\.com\/forms\/.+entry\.\d+=ITEM/.test(cfg().form || "") && /entry\.\d+=NOTE/.test(cfg().form || "");
  const css = `button.repbtn{all:unset;box-sizing:border-box;cursor:pointer;font:inherit;font-size:.72rem;color:var(--color-muted,inherit);opacity:.55;margin:8px 0 0;display:block;margin-left:auto;width:max-content}
button.repbtn:hover,button.repbtn:focus-visible{opacity:1;text-decoration:underline;text-underline-offset:3px}
button.repbtn:focus-visible{outline:2px solid var(--color-focus,currentColor);outline-offset:2px}
.card > button.repbtn{margin:0 16px 10px auto}
#repdlg{max-width:520px;width:calc(100% - 32px);border:2px solid var(--color-edge,#222);background:var(--color-paper-3,#fff);color:var(--color-ink,#111);padding:20px;font:inherit}
#repdlg::backdrop{background:rgb(0 0 0/.5)}
#repdlg h2{margin:0 0 8px;font-size:1.1rem}
#repdlg .what{font-size:.85rem;opacity:.75;margin:0 0 10px;max-height:6em;overflow:auto}
#repdlg textarea{width:100%;box-sizing:border-box;min-height:7em;font:inherit;padding:8px;border:1px solid var(--color-rule,#999);background:var(--color-paper,#fff);color:inherit}
#repdlg .rrow{display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap}
#repdlg .rmsg{font-size:.85rem;margin-top:8px}`;
  let dlg = null, cur = null;
  // style the links as soon as the page loads (not on first click)
  const st = document.createElement("style"); st.textContent = css; document.head.append(st);
  function build() {
    dlg = document.createElement("dialog"); dlg.id = "repdlg";
    dlg.innerHTML = `<h2>Report an issue</h2><p class="what" id="repwhat"></p><label for="reptxt" style="font-size:.85rem">What's wrong or missing?</label><textarea id="reptxt" placeholder="e.g. The POH says 62 KIAS, not 63"></textarea><div class="rmsg" id="repmsg" aria-live="polite"></div><div class="rrow"><button type="button" class="btn" id="repx">Cancel</button><button type="button" class="btn pri" id="repgo">Send</button></div>`;
    document.body.append(dlg);
    // keep the page's keyboard shortcuts (Space, 1/2/3, Enter) out of the dialog
    dlg.addEventListener("keydown", e => e.stopPropagation());
    dlg.querySelector("#repx").onclick = () => dlg.close();
    dlg.querySelector("#repgo").onclick = send;
  }
  async function send() {
    const note = dlg.querySelector("#reptxt").value.trim(), msg = dlg.querySelector("#repmsg"), go = dlg.querySelector("#repgo");
    if (!note) { msg.textContent = "Add a short note so the owner knows what to fix."; return; }
    const item = cur + "\nPage: " + location.href;
    const url = new URL(cfg().form.replace(/&amp;/g, "&"));
    const fields = new URLSearchParams();
    for (const [k, v] of url.searchParams) if (k.startsWith("entry.")) fields.set(k, v === "ITEM" ? item : v === "NOTE" ? note : v);
    go.disabled = true; msg.textContent = "Sending…";
    try {
      await fetch(url.origin + url.pathname.replace(/\/viewform$/, "/formResponse"), { method: "POST", mode: "no-cors", body: fields });
      msg.textContent = "Sent. Thanks!"; setTimeout(() => dlg.close(), 1200);
    } catch (e) {
      // fall back to opening the form with everything filled in
      const u = new URL(url); for (const [k, v] of fields) u.searchParams.set(k, v);
      window.open(u.toString(), "_blank", "noopener"); msg.textContent = "Opened the form in a new tab. Press Submit there.";
    }
    go.disabled = false;
  }
  // what: one line naming the item; text: the item's own text
  window.reportIssue = (what, text) => {
    if (!dlg) build();
    cur = what + (text ? "\n" + text : "");
    dlg.querySelector("#repwhat").textContent = what + (text ? ": " + String(text).replace(/<[^>]+>/g, "").slice(0, 300) : "");
    dlg.querySelector("#reptxt").value = ""; dlg.querySelector("#repmsg").textContent = "";
    dlg.showModal(); dlg.querySelector("#reptxt").focus();
  };
  // a small link to drop into a card; empty when no form is set up yet
  window.reportBtn = () => ready() ? `<button type="button" class="repbtn" data-report>Report an issue</button>` : "";
})();
