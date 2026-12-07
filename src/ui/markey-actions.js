// Everything that asks Markey (Claude) for something. Each one:
//   1. checks the limits (logic/limits.js) and stops with a reason if they're used up
//   2. shows a loading state
//   3. asks, then saves the answer and the usage count
//   4. shows a friendly error if anything goes wrong
import { canUseAi, recordAi, today } from "../logic/limits.js";
import { lookUpMovie, claudePicks, writeTasteSummary, movieDetails, friendlyError } from "../ai/claude.js";

export function createMarkeyActions({ store, ui, render }) {
  const blocked = (kind) => {
    const check = canUseAi(store.state.me.ai, kind);
    return check.ok ? null : check.reason;
  };
  const used = (kind, extra = {}) => store.patchMe({ ai: recordAi(store.state.me.ai, kind), ...extra });
  const entriesWith = (s) => Object.entries(store.state.me.entries).filter(([, e]) => e.s === s);

  return {
    async askPicks(ctx) {
      const stop = blocked("picks");
      if (stop) { ui.ai = { loading: false, error: stop }; render(); return; }
      ui.ai = { loading: true, error: "" };
      render();
      const ratedList = entriesWith("watched")
        .filter(([, e]) => e.r)
        .map(([id, e]) => ({ ...ctx.byId.get(id), rating: e.r }))
        .filter((x) => x.title)
        .sort((a, b) => Math.abs(b.rating - 3) - Math.abs(a.rating - 3))
        .slice(0, 40);
      const titles = (s) => entriesWith(s).map(([id]) => ctx.byId.get(id)?.title).filter(Boolean);
      try {
        const items = await claudePicks({ ratedList, wantTitles: titles("want").slice(0, 40), avoidTitles: titles("watched") });
        used("picks", { picks: { day: today(), items } });
        ui.ai = { loading: false, error: items.length ? "" : "Markey came back empty. Try again tomorrow." };
      } catch (e) {
        ui.ai = { loading: false, error: friendlyError(e) };
      }
      render();
    },

    async getDetails(movie) {
      ui.detailsError = "";
      ui.detailsLoading = movie.id;
      render();
      try {
        // Someone may already have looked it up: that costs nothing.
        if (await store.getDetails(movie.id)) return;
        const stop = blocked("details");
        if (stop) { ui.detailsError = stop; return; }
        const d = await movieDetails(movie);
        used("details");
        if (d) await store.saveDetails(movie.id, d);
      } catch (e) {
        ui.detailsError = friendlyError(e);
      } finally {
        ui.detailsLoading = null;
        render();
      }
    },

    async writeSummary(ctx) {
      const stop = blocked("summary");
      if (stop) { ui.summaryError = stop; render(); return; }
      ui.summaryLoading = true;
      ui.summaryError = "";
      render();
      const rated = entriesWith("watched").filter(([, e]) => e.r).sort((a, b) => b[1].r - a[1].r);
      const title = ([id]) => ctx.byId.get(id)?.title;
      try {
        const text = await writeTasteSummary({
          taste: ctx.taste,
          favourites: rated.slice(0, 8).map(title).filter(Boolean),
          lows: rated.filter(([, e]) => e.r <= 2.5).slice(-4).map(title).filter(Boolean),
        });
        used("summary", text ? { tasteSummary: text, tasteSummaryAt: Date.now() } : {});
      } catch (e) {
        ui.summaryError = friendlyError(e);
      }
      ui.summaryLoading = false;
      render();
    },

    async lookUp(query) {
      const stop = blocked("lookup");
      if (stop) { ui.add = { ...ui.add, manual: true, error: stop }; render(); return; }
      ui.add = { ...ui.add, loading: true, preview: null, manual: false, error: "" };
      render();
      try {
        const m = await lookUpMovie(query);
        used("lookup");
        ui.add = m ? { ...ui.add, loading: false, preview: m, manual: false, error: "" }
          : { ...ui.add, loading: false, preview: null, manual: true, error: "Markey couldn't find that one. Type the details instead." };
      } catch (e) {
        ui.add = { ...ui.add, loading: false, preview: null, manual: true, error: `${friendlyError(e)} You can type the details instead.` };
      }
      render();
    },
  };
}
