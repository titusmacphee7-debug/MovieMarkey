// Saves achievements as you earn them, and celebrates each new one.
// Runs after every draw. Earned badges are kept in your record (people.doc.badges), so they
// stay even if a number later drops (unmarking a movie) and friends can see them.
//
// If you do this: celebrate everything the first time this runs for someone
// Then this happens: an existing member gets dozens of toasts at once for things they did
// weeks ago. So the first check saves what's already earned quietly (badgesSince marks it).
import { newlyEarned } from "../logic/achievements.js";
import { popcorn } from "./confetti.js";
import { play } from "./sound.js";
import { motionOff } from "./prefs.js";

let pending = false;

export function checkAchievements({ store, ctx, toast }) {
  const state = store.state;
  if (pending || (state.mode !== "shared" && state.mode !== "local") || !state.canWrite) return;
  const fresh = newlyEarned(ctx.achievements, state.me.badges);
  const firstTime = !state.me.badgesSince;
  if (!fresh.length && !firstTime) return;
  const now = Date.now();
  const badges = { ...state.me.badges };
  for (const a of fresh) badges[a.id] = now;
  // After this draw: saving redraws the page, and a draw shouldn't start another one.
  pending = true;
  queueMicrotask(() => {
    pending = false;
    if (store.patchMe({ badges, badgesSince: state.me.badgesSince || now }) === false || firstTime || !fresh.length) return;
    const best = fresh[fresh.length - 1];
    toast(fresh.length === 1 ? `Achievement unlocked: ${best.name}` : `${fresh.length} achievements unlocked, including ${best.name}`);
    play("mark");
    if (!motionOff()) popcorn();
  });
}
