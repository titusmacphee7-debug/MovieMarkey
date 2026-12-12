// Taps and changes inside the settings sidebar (ui/settings.js).
import { GENRES } from "../logic/catalog.js";
import { peopleIndex } from "../logic/filter.js";
import { getPrefs, setPrefs } from "./prefs.js";
import { play } from "./sound.js";
import { auth } from "../store/auth.js";
import { parseV1Export } from "../v2/import-v1.js";
import { clearRecent } from "./recent-searches.js";
import { forgetBell } from "./bell.js";
import { bindThemePicker } from "./theme-picker.js";

export function bindSettingsEvents({ store, ui, render, toast, getCtx, did }) {
  const patchSettings = (patch) => did(store.patchMe({ settings: { ...store.state.me.settings, ...patch } }));
  const patchExclude = (patch) => patchSettings({ exclude: { ...store.state.me.settings.exclude, ...patch } });

  // What the typed text matches: a genre, a person, or a movie ("Title (Year)" or just the title).
  function matchExclude(text) {
    const t = text.trim().toLowerCase();
    if (!t) return null;
    const genre = GENRES.find((g) => g.toLowerCase() === t);
    if (genre) return { kind: "genres", value: genre };
    const movies = getCtx().allMovies;
    const person = peopleIndex(movies).find((p) => p.name.toLowerCase() === t);
    if (person) return { kind: "people", value: person.name };
    const movie = movies.find((m) => `${m.title} (${m.year || "?"})`.toLowerCase() === t) || movies.find((m) => m.title.toLowerCase() === t);
    if (movie) return { kind: "movies", value: movie.id };
    return null;
  }

  const actions = {
    // ---- v2 only ----
    // Recent searches live in this browser, not your account, so leaving forgets them:
    // the next person to sign in on this device shouldn't see what you searched.
    "sign-out": () => { clearRecent(); forgetBell(); return auth.signOut(); },
    "delete-account": async () => {
      ui.confirmDelete = false;
      try { await auth.deleteAccount(); clearRecent(); forgetBell(); location.reload(); }
      catch { toast("Your account wasn't deleted. Try again."); render(); }
    },
    "import-check": () => {
      ui.importText = document.querySelector("#import-text")?.value || "";
      try { ui.importPreview = parseV1Export(ui.importText); ui.importError = ""; }
      catch (e) { ui.importPreview = null; ui.importError = e.message; }
      render();
    },
    "import-cancel": () => { Object.assign(ui, { importText: "", importPreview: null, importError: "" }); render(); },
    "import-go": async () => {
      const p = ui.importPreview;
      if (!p) return;
      const out = await store.importV1(p);
      if (!did(out.ok)) return;
      Object.assign(ui, { importText: "", importPreview: null, importError: "" });
      toast(`Brought over ${p.counts.movies} movies and ${out.reviews} reviews`);
      play("mark");
      render();
    },

    // The TV app: link a TV by the code it shows, or unlink every TV.
    "tv-link": async () => {
      const code = (document.querySelector("#tv-code")?.value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      ui.tvCode = code;
      if (code.length !== 6) {
        Object.assign(ui, { tvMsg: "The code on your TV is 6 letters and numbers.", tvErr: true });
        return render();
      }
      Object.assign(ui, { tvBusy: true, tvMsg: "", tvErr: false });
      render();
      try {
        await auth.tv("claim", { code });
        Object.assign(ui, { tvCode: "", tvMsg: "Linked! Your TV will show your movies in a few seconds.", tvErr: false });
        play("mark");
      } catch (e) {
        Object.assign(ui, { tvMsg: e.message, tvErr: true });
      }
      ui.tvBusy = false;
      render();
    },
    "tv-unlink": async () => {
      try {
        await auth.tv("unlink");
        Object.assign(ui, { tvMsg: "Every TV is unlinked. They'll show a new code next time they open.", tvErr: false });
      } catch (e) {
        Object.assign(ui, { tvMsg: e.message, tvErr: true });
      }
      render();
    },

    // Your data as a file (the same thing "Copy my data" copies), made in the browser:
    // nothing is sent anywhere.
    "export-file": async () => {
      try {
        const json = JSON.stringify(await store.exportMine(), null, 2);
        const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        const a = Object.assign(document.createElement("a"), { href: url, download: "moviemarkey-my-data.json" });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast("Saved to your downloads as moviemarkey-my-data.json");
      } catch { toast("Couldn't make the file. Use Copy my data instead."); }
    },
    // Hear how loud the sounds are without having to mark a movie.
    "sound-test": () => play("mark"),
    // Recent searches are kept in this browser only: forget them here.
    "recent-clear": () => { clearRecent(); toast("Recent searches forgotten"); render(); },

    "delete-ask": () => { ui.confirmDelete = true; render(); },
    "delete-cancel": () => { ui.confirmDelete = false; render(); },
    "delete-mine": async () => {
      ui.confirmDelete = false;
      if (await store.deleteMine()) { clearRecent(); forgetBell(); toast("Your data is deleted"); ui.settings = false; }
      else did(false);
      render();
    },
  };

  // Enter in the TV code box links the TV.
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && ev.target instanceof Element && ev.target.id === "tv-code") {
      ev.preventDefault();
      actions["tv-link"]();
    }
  });

  document.addEventListener("click", (ev) => {
    const t = ev.target.closest("[data-unexclude],[data-maxrating],[data-visibility],[data-action]");
    if (!t || !t.closest(".side")) return;
    const d = t.dataset;
    if (d.unexclude !== undefined) {
      const list = store.state.me.settings.exclude[d.unexclude];
      if (Array.isArray(list)) patchExclude({ [d.unexclude]: list.filter((x) => x !== d.v) });
    } else if (d.maxrating !== undefined) {
      patchSettings({ maxRating: d.maxrating });
    } else if (d.visibility !== undefined) {
      patchSettings({ profileVisibility: d.visibility === "everyone" ? "everyone" : "friends" });
    } else if (Object.hasOwn(actions, d.action)) {
      actions[d.action]();
      return;
    } else return;
    play("click");
  });

  document.addEventListener("change", (ev) => {
    const el = ev.target;
    switch (el.id) {
      case "set-muted": setPrefs({ muted: el.checked }); render(); play("click"); break;
      case "set-volume": setPrefs({ volume: Number(el.value) / 100 }); render(); play("mark"); break;
      case "set-motion": setPrefs({ reduceMotion: el.checked }); render(); play("click"); break;
      case "set-unrated": patchSettings({ hideUnrated: el.checked }); break;
      case "set-insearch": patchSettings({ excludeInSearch: el.checked }); break;
      case "exclude-input": {
        const hit = matchExclude(el.value);
        ui.excludeMiss = hit ? "" : el.value.trim();
        if (hit) {
          const list = store.state.me.settings.exclude[hit.kind];
          if (!list.includes(hit.value) && patchExclude({ [hit.kind]: [...list, hit.value] })) toast("Excluded");
          el.value = "";
        }
        render();
        break;
      }
      default: break;
    }
  });

  // The volume label follows the slider while dragging.
  document.addEventListener("input", (ev) => {
    if (ev.target.id !== "set-volume") return;
    const label = ev.target.nextElementSibling;
    if (label) label.textContent = `${ev.target.value}%`;
    setPrefs({ volume: Number(ev.target.value) / 100 });
  });

  bindThemePicker({ toast });

  return { prefs: getPrefs };
}
