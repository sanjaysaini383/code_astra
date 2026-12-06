/** Request limits for the API route. In-memory, per instance; good enough for a demo deployment. */

export const MAX_REQUEST_CHARS = Number(process.env.MAX_REQUEST_CHARS) || 6000;
export const RATE_LIMIT_PER_MINUTE = Number(process.env.RATE_LIMIT_PER_MINUTE) || 20;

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
