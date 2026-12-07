// AI usage limits. Every Claude request goes through canUseAi() first.
// Change the numbers here to loosen or tighten them.
export const AI_LIMITS = {
  perDay: 6,           // total Claude requests per person per day
  picksPerDay: 1,      // "Ask Markey" picks per day (results are saved, so reloading is free)
  summaryEveryDays: 7, // taste summary rewrite at most once a week
};

// Today's date in the person's own time zone, like "2026-12-07".
export function today(now = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// usage: { day, used, picksDay, summaryAt } saved on the person's own record.
// kind: "picks" | "summary" | "details" | "lookup"
export function canUseAi(usage = {}, kind, now = new Date()) {
  const day = today(now);
  const used = usage.day === day ? usage.used || 0 : 0;
  if (used >= AI_LIMITS.perDay) return { ok: false, reason: "Markey's done for today. He'll be back tomorrow." };
  if (kind === "picks" && usage.picksDay === day) return { ok: false, reason: "You've had today's picks. New ones tomorrow." };
  if (kind === "summary" && usage.summaryAt) {
    const days = (now.getTime() - usage.summaryAt) / 86400000;
    if (days < AI_LIMITS.summaryEveryDays) {
      const left = Math.ceil(AI_LIMITS.summaryEveryDays - days);
      return { ok: false, reason: `You can rewrite this in ${left} day${left === 1 ? "" : "s"}.` };
    }
  }
  return { ok: true, left: AI_LIMITS.perDay - used };
}

// Returns the updated usage record after one request of this kind.
export function recordAi(usage = {}, kind, now = new Date()) {
  const day = today(now);
  const next = { ...usage, day, used: (usage.day === day ? usage.used || 0 : 0) + 1 };
  if (kind === "picks") next.picksDay = day;
  if (kind === "summary") next.summaryAt = now.getTime();
  return next;
}
