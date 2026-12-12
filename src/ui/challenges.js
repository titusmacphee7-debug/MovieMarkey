// Challenges (NOD-442): the taps and typing for the Challenges page and the Friends tab
// strip (ui/views/challenges.js), and keeping your own count in the database up to date.
//
// Everything here uses its own data-ch* attributes and its own listeners, so the big
// events file (ui/events.js) doesn't need to know challenges exist.
import { quickStarts, blankForm, progressOf, checkChallenge, MAX_GOAL } from "../logic/challenges.js";
import { allSeries, franchiseById } from "../logic/franchises.js";
import { chalUi } from "./views/challenges.js";
import { play } from "./sound.js";
import { popcorn } from "./confetti.js";
import { motionOff } from "./prefs.js";

const FIRST_TARGET = { any: "", genre: "Horror", decade: "1980s" };

export function bindChallenges({ store, ui, render, toast, getCtx }) {
  const openForm = (values) => {
    chalUi(ui).form = { ...blankForm(), ...values, invite: [], saving: false, error: "" };
    render();
    // The form opens at the top of the page: put the cursor in it, for keyboards.
    setTimeout(() => {
      const el = document.getElementById("ch-form");
      el?.scrollIntoView?.({ block: "start", behavior: motionOff() ? "auto" : "smooth" });
      document.getElementById("ch-goal")?.focus({ preventScroll: true });
    }, 60);
  };

  document.addEventListener("click", async (ev) => {
    const t = ev.target.closest("[data-ch]");
    if (!t) return;
    const ch = chalUi(ui);
    const act = t.dataset.ch;
    const id = t.dataset.id;
    play("click");
    if (act === "new") { if (!location.hash.startsWith("#challenges")) location.hash = "#challenges"; openForm({}); return; }
    if (act === "quick") {
      const ctx = getCtx();
      const q = quickStarts(Date.now(), { going: allSeries({ entries: ctx.state.me.entries, byId: ctx.byId }).going }).find((x) => x.key === t.dataset.v);
      if (q) openForm({ kind: q.kind, target: q.target, goal: String(q.goal), start: q.start, end: q.end, name: q.name || "" });
      return;
    }
    if (act === "close") { ch.form = null; render(); return; }
    if (act === "kind" && ch.form) {
      const kind = t.dataset.v;
      if (kind === ch.form.kind) return;
      // Each kind starts on a sensible pick: a series you're partway through, if any.
      let target = FIRST_TARGET[kind] ?? "";
      if (kind === "series") {
        const ctx = getCtx();
        const s = allSeries({ entries: ctx.state.me.entries, byId: ctx.byId });
        target = (s.going[0] || s.fresh[0] || s.all[0])?.id || "";
      }
      Object.assign(ch.form, { kind, target, error: "" });
      fitGoal(ch.form, kind === "series");
      render();
      return;
    }
    if (act === "dates" && ch.form) { Object.assign(ch.form, { start: t.dataset.a, end: t.dataset.b, error: "" }); render(); return; }
    if (act === "more") { ch.showOver = !ch.showOver; render(); return; }
    if (act === "ask") { ch.confirm = id; render(); return; }
    if (act === "keep") { ch.confirm = null; render(); return; }
    if (act === "join") {
      const ok = await store.joinChallenge(id);
      toast(ok ? "You're in! Movies you mark Watched now count." : "That didn't save. Try again.");
      if (ok) play("chime");
      return;
    }
    if (act === "leave") {
      ch.confirm = null;
      const ok = await store.leaveChallenge(id);
      toast(ok ? "Challenge left" : "That didn't save. Try again.");
      return;
    }
    if (act === "delete") {
      ch.confirm = null;
      const ok = await store.deleteChallenge(id);
      toast(ok ? "Challenge deleted" : "That didn't delete. Try again.");
    }
  });

  // Esc inside the form closes it, and the cursor goes back to "Start a challenge".
  document.addEventListener("keydown", (ev) => {
    const ch = chalUi(ui);
    if (ev.key !== "Escape" || !ch.form || !ev.target.closest?.("#ch-form")) return;
    ev.preventDefault();
    ev.stopPropagation();
    ch.form = null;
    render();
    setTimeout(() => document.querySelector('[data-ch="new"]')?.focus({ preventScroll: true }), 40);
  }, true);

  // Typing is kept as you go: a friend climbing the leaderboard redraws the page, and a
  // redraw would otherwise wipe a half-filled form.
  document.addEventListener("input", (ev) => {
    const f = chalUi(ui).form;
    const field = ev.target.dataset?.chField;
    if (!f || !field) return;
    f[field] = field === "goal" ? ev.target.value.replace(/[^0-9]/g, "").slice(0, 3) : ev.target.value;
    f.error = "";
    // Selects and dates change what the preview line says, so redraw; typing a name doesn't.
    if (ev.target.tagName === "SELECT" || ev.target.type === "date") { if (field === "target") fitGoal(f, f.kind === "series"); render(); }
  });
  document.addEventListener("change", (ev) => {
    const f = chalUi(ui).form;
    if (!f) return;
    if (ev.target.dataset?.chField === "goal") { render(); return; } // the preview catches up once you leave the box
    const who = ev.target.dataset?.chInvite;
    if (!who) return;
    const set = new Set(f.invite);
    if (ev.target.checked) set.add(who); else set.delete(who);
    f.invite = [...set];
    f.error = "";
    render();
  });

  document.addEventListener("submit", async (ev) => {
    if (!ev.target.dataset || !("chForm" in ev.target.dataset)) return;
    ev.preventDefault();
    const f = chalUi(ui).form;
    if (!f || f.saving) return;
    const goal = Number(f.goal);
    const wrong = checkChallenge({ ...f, goal, friends: getCtx().rel.friends });
    if (wrong) { f.error = wrong; render(); return; }
    f.saving = true;
    render();
    const problem = await store.startChallenge({ ...f, goal });
    if (problem) { f.saving = false; f.error = problem; render(); return; }
    const invited = f.invite.length;
    chalUi(ui).form = null;
    play("chime");
    if (!motionOff()) popcorn();
    toast(invited ? `Challenge on! ${invited === 1 ? "Your friend sees" : `${invited} friends see`} it on their Friends tab.` : "Challenge on! Mark movies Watched to climb.");
    render();
  });
}

// A series goal can't be more than the series has movies. Picking a series starts the goal
// on all of them ("finish it"); you can lower it after.
function fitGoal(f, wholeSeries = false) {
  const max = f.kind === "series" ? Math.min(MAX_GOAL, franchiseById(f.target)?.movies.length || MAX_GOAL) : MAX_GOAL;
  f.goal = String(wholeSeries ? max : Math.min(Number(f.goal) || 1, max));
}

// ---- keeping my count up to date --------------------------------------------------
// After each draw: for every challenge I've joined, work my count out from my movies and,
// if it's different from what the database has, send it. People who can't see my movies
// (a friend's friend in the same challenge) see this number on their leaderboard.
//
// If you do this: send it on every draw without the "sent" check
// Then this happens: every redraw (each letter typed in Search) writes to the database.
const sent = new Map(); // challenge id -> "count:finishedAt" last sent (or being sent)
let celebrated = null;  // challenge ids already finished when this visit started

export function syncChallenges({ store, ctx, toast }) {
  const state = store.state;
  if (!state.challengesOn || state.mode !== "shared" || !state.canWrite) return;
  const finishedNow = new Set();
  for (const c of state.challenges) {
    const mine = c.members.find((m) => m.person === state.meId);
    if (mine?.status !== "joined") continue;
    const p = progressOf(c, state.me.entries, ctx.byId);
    if (p.finishedAt) finishedNow.add(c.id);
    const key = `${p.count}:${p.finishedAt || 0}`;
    if (key === `${mine.progress}:${mine.finishedAt || 0}` || sent.get(c.id) === key) continue;
    sent.set(c.id, key);
    store.reportChallenge(c.id, { progress: p.count, finishedAt: p.finishedAt }).then((ok) => { if (!ok) sent.delete(c.id); });
  }
  // Finishing one is worth a moment: confetti and a toast, once, the moment it happens.
  if (celebrated === null) { celebrated = finishedNow; return; }
  for (const id of finishedNow) {
    if (celebrated.has(id)) continue;
    celebrated.add(id);
    queueMicrotask(() => {
      toast("Challenge complete! 🏆");
      play("mark");
      if (!motionOff()) popcorn();
    });
  }
}
