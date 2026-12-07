/** Request limits for the API route. In-memory, per instance; good enough for a demo deployment. */

export const MAX_REQUEST_CHARS = Number(process.env.MAX_REQUEST_CHARS) || 6000;
export const RATE_LIMIT_PER_MINUTE = Number(process.env.RATE_LIMIT_PER_MINUTE) || 20;
/**
 * Model calls allowed per minute across every user of this instance. Gemini's free tier allows 15 requests a
 * minute per key; the per-IP limit above does not protect that, so two people clicking through samples would
 * exhaust the key and every later review would silently fall back to code-only. Reserve below the quota and
 * tell the user when the model was skipped.
 */
export const MODEL_CALLS_PER_MINUTE = Number(process.env.MODEL_CALLS_PER_MINUTE) || 10;

const modelCalls: number[] = [];

/** Reserve one model call in the shared per-minute budget. False means run code-only and say so. */
export function reserveModelCall(now = Date.now()): boolean {
  const windowStart = now - 60_000;
  while (modelCalls.length && modelCalls[0] <= windowStart) modelCalls.shift();
  if (modelCalls.length >= MODEL_CALLS_PER_MINUTE) return false;
  modelCalls.push(now);
  return true;
}

/** Test hook. */
export function resetModelBudget(): void {
  modelCalls.length = 0;
}

const hits = new Map<string, number[]>();

export function rateLimited(key: string, now = Date.now()): boolean {
  const windowStart = now - 60_000;
  const list = (hits.get(key) ?? []).filter((t) => t > windowStart);
  if (list.length >= RATE_LIMIT_PER_MINUTE) {
    hits.set(key, list);
    return true;
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => t > windowStart)) hits.delete(k);
  }
  return false;
}

export function clientKey(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  return (fwd ? fwd.split(",")[0].trim() : headers.get("x-real-ip")) || "anonymous";
}
