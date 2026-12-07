// Picks where data is saved: Claude's database if this page can use it,
// otherwise this browser only.
//
// If you do this: lower TIMEOUT a lot
// Then this happens: on a slow connection the page gives up on the database and
// saves to this browser only, so changes won't reach your other devices.
import { createClaudeAdapter } from "./adapters/claude-db.js";
import { createBrowserAdapter } from "./adapters/browser.js";

const TIMEOUT = 15000;

export async function chooseAdapter() {
  let timedOut = false;
  const shared = await Promise.race([
    createClaudeAdapter().catch(() => null),
    new Promise((r) => setTimeout(() => { timedOut = true; r(null); }, TIMEOUT)),
  ]);
  if (shared) return shared;
  return createBrowserAdapter(timedOut
    ? "Couldn't reach your account, so changes are saved on this device only. Reload to try again."
    : "");
}
