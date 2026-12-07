// Every tap, form and keypress. Buttons say what they do with data-* attributes
// (data-open, data-status, data-action, ...); this file reads them and acts.
import { cleanMovie } from "../logic/catalog.js";
import { isCatalogMovie } from "./derive.js";

const RESET_ADD = () => ({ loading: false, preview: null, manual: false, error: "" });

export function bindEvents({ store, ui, render, toast, markey, getCtx }) {
  const $ = (s) => document.querySelector(s);

  // Store changes return false when they can't happen yet.
  const did = (ok, message) => {
    if (ok === false) toast(store.state.mode === "loading" ? "Still loading, try again in a second" : "This page is read-only for you");
    else if (message) toast(message);
    return ok !== false;
  };
  const open = (id) => { Object.assign(ui, { sheet: id, privacy: false, starter: null, detailsError: "", exportText: "" }); render(); };
  const close = () => { Object.assign(ui, { sheet: null, privacy: false, starter: null, exportText: "" }); render(); };

  const actions = {
    close,
    privacy: () => { Object.assign(ui, { privacy: true, sheet: null, starter: null }); render(); },
    "dismiss-note": () => store.clearNote(),
    "save-review": async (d) => {
      const text = ui.drafts[d.id] ?? document.getElementById(`review-${d.id}`)?.value ?? "";
      if (await store.setReview(d.id, text)) { delete ui.drafts[d.id]; toast("Review saved"); }
      else did(false);
    },
    "get-details": (d) => { const m = getCtx().byId.get(d.id); if (m) markey.getDetails(m); },
    "ask-markey": () => markey.askPicks(getCtx()),
    "write-summary": () => markey.writeSummary(getCtx()),
    "pick-add": (d) => {
      const m = getCtx().byId.get(d.id);
      if (m && !isCatalogMovie(m.id) && !store.state.added.has(m.id)) store.addMovie(m);
      did(store.setStatus(d.id, "want"), "Marked it!");
    },
    "inbox-add": (d) => { if (did(store.setStatus(d.id, "want"), "Marked it!")) store.setSeen(d.rec, "added"); },
    "inbox-dismiss": (d) => did(store.setSeen(d.rec, "dismissed")),
    "add-lookup": () => markey.lookUp(ui.q.trim()),
    "add-manual": () => { ui.add = { ...RESET_ADD(), manual: true }; render(); },
    "add-cancel": () => { ui.add = RESET_ADD(); render(); },
    "add-save": async () => {
      const m = ui.add.preview;
      if (m && did(await store.addMovie(m))) { ui.add = RESET_ADD(); open(m.id); }
    },
    "welcome-done": () => did(store.patchMe({ welcomed: true })),
    "friend-tip-done": () => did(store.patchMe({ friendTipDone: true })),
    "starter-open": () => {
      const cur = store.state.me.starter || {};
      Object.assign(ui, { starter: { love: [...(cur.love || [])], skip: [...(cur.skip || [])], era: cur.era || "any" }, sheet: null });
      render();
    },
    "starter-save": () => {
      if (did(store.patchMe({ starter: ui.starter, welcomed: true }), "Markey's got a head start!")) { ui.starter = null; render(); }
    },
    export: async () => {
      const json = JSON.stringify(store.exportMine(), null, 2);
      try { await navigator.clipboard.writeText(json); toast("Your data is copied"); }
      catch { ui.exportText = json; render(); } // show it so it can be copied by hand
    },
  };

  document.addEventListener("click", (ev) => {
    const t = ev.target.closest("[data-open],[data-status],[data-rate],[data-action],[data-lib],[data-genre],[data-friend],[data-ftab],[data-sgenre],[data-era]");
    if (!t) return;
    const d = t.dataset;

    if (d.open !== undefined) { ev.preventDefault(); open(d.open); return; }
    if (d.status !== undefined) {
      const msg = d.status === "want" ? "Marked it!" : d.status === "watched" ? "Nice. Now rate it." : "";
      did(store.setStatus(d.id, d.status || null), msg);
      return;
    }
    if (d.rate !== undefined) {
      const r = Number(d.rate);
      did(store.setRating(d.id, store.state.me.entries[d.id]?.r === r ? null : r));
      return;
    }
    if (d.lib !== undefined) { ui.lib = d.lib === "want" ? "want" : "watched"; if (ui.tab !== "library") location.hash = "#library"; render(); return; }
    if (d.genre !== undefined) { ui.genre = d.genre; render(); return; }
    if (d.friend !== undefined) { ui.friend = d.friend || null; ui.friendTab = "all"; render(); window.scrollTo(0, 0); return; }
    if (d.ftab !== undefined) { ui.friendTab = d.ftab; render(); return; }
    if (d.sgenre !== undefined && ui.starter) {
      // Tap cycles: nothing -> love -> skip -> nothing
      const g = d.sgenre;
      const { love, skip } = ui.starter;
      if (love.includes(g)) ui.starter = { ...ui.starter, love: love.filter((x) => x !== g), skip: [...skip, g] };
      else if (skip.includes(g)) ui.starter = { ...ui.starter, skip: skip.filter((x) => x !== g) };
      else ui.starter = { ...ui.starter, love: [...love, g] };
      render();
      return;
    }
    if (d.era !== undefined && ui.starter) { ui.starter = { ...ui.starter, era: d.era }; render(); return; }
    if (Object.hasOwn(actions, d.action)) actions[d.action](d);
  });

  document.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const form = ev.target;
    if (form.dataset.form === "add-manual") {
      const m = cleanMovie({
        title: $("#add-title").value,
        year: $("#add-year").value,
        genres: [$("#add-genre").value],
        director: $("#add-director").value,
      });
      if (!m) { ui.add = { ...ui.add, error: "Give the movie a title." }; render(); return; }
      if (did(await store.addMovie(m))) { ui.add = RESET_ADD(); open(m.id); }
    }
    if (form.dataset.form === "send") {
      const id = form.dataset.id;
      ui.send = { sending: true, sentFor: null };
      render();
      const ok = await store.sendRec($("#send-to").value, id, $("#send-note").value);
      ui.send = { sending: false, sentFor: ok ? id : null };
      toast(ok ? "Recommendation sent" : "That didn't send. Try again.");
      render();
    }
  });

  document.addEventListener("input", (ev) => {
    const t = ev.target;
    if (t.id === "q") { ui.q = t.value; ui.add = RESET_ADD(); render(); }
    if (t.dataset.draft) ui.drafts[t.dataset.draft] = t.value;
  });
  document.addEventListener("change", (ev) => {
    if (ev.target.id === "sort") { ui.sort = ev.target.value; render(); }
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && (ui.sheet || ui.privacy || ui.starter)) close();
  });
}
