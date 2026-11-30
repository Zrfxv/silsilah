// Small in-memory fixed-window limiter. Per process only: behind several instances use a shared store.
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  if (buckets.size > 10000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  b.count += 1;
  return b.count <= limit;
}

export function resetRateLimits() {
  buckets.clear();
}

/** True when the key has already used up its allowance in the current window. Does not count. */
export function isLimited(key: string, limit: number, now = Date.now()): boolean {
  const b = buckets.get(key);
  return !!b && b.resetAt > now && b.count >= limit;
}

/** Counts one failure for the key. */
export function recordFailure(key: string, windowMs: number, now = Date.now()) {
  rateLimit(key, Number.MAX_SAFE_INTEGER, windowMs, now);
}

export function clearRateLimit(key: string) {
  buckets.delete(key);
}

/**
 * Client address from proxy headers. Headers are client controlled unless a trusted
 * reverse proxy overwrites them, so they are only read when TRUST_PROXY=true.
 */
export function clientIp(req: { headers: Headers }, trustProxy = process.env.TRUST_PROXY === "true"): string {
  if (!trustProxy) return "direct";
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}
