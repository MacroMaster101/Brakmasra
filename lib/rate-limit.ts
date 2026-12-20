import { getSupabaseServerClient } from "@/lib/supabase";

type Result = { allowed: boolean; remaining: number };
type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const MAX_MEMORY_BUCKETS = 10_000;
const MEMORY_SWEEP_INTERVAL_MS = 60_000;
let nextMemorySweepAt = 0;

function pruneMemoryBuckets(now: number) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  nextMemorySweepAt = now + MEMORY_SWEEP_INTERVAL_MS;
}

function makeMemoryRoom(now: number) {
  if (now >= nextMemorySweepAt || buckets.size >= MAX_MEMORY_BUCKETS) {
    pruneMemoryBuckets(now);
  }

  if (buckets.size < MAX_MEMORY_BUCKETS) return;
  const oldestKey = buckets.keys().next().value;
  if (typeof oldestKey === "string") buckets.delete(oldestKey);
}

/**
 * Process-local fallback. Bounds a single instance only: used when Supabase is
 * not configured, or when the shared counter is unreachable.
 */
function memoryLimit(key: string, limit: number, windowMs: number): Result {
  const now = Date.now();
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    if (current) buckets.delete(key);
    makeMemoryRoom(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1 };
  }
  if (current.count >= limit) return { allowed: false, remaining: 0 };
  current.count += 1;
  return { allowed: true, remaining: limit - current.count };
}

const WARN_INTERVAL_MS = 60_000;
let nextWarningAt = 0;

/** Reports the outage once a minute per instance. Keys are never logged: they hold visitor addresses. */
function reportOutage(code: string | undefined) {
  const now = Date.now();
  if (now < nextWarningAt) return;
  nextWarningAt = now + WARN_INTERVAL_MS;
  console.error("Shared rate limits are unavailable; using stricter limits per server.", { event: "rate_limit_degraded", code });
}

/**
 * Shared rate limit, counted in PostgreSQL so every server instance enforces
 * one budget. If the counter can't be reached, each instance allows half as
 * much on its own count, and `whenUnavailable: "deny"` refuses instead. Use
 * that for guesses at a short code, where a budget per instance is too many.
 */
export async function rateLimit(
  key: string,
  limit = 5,
  windowMs = 60_000,
  { whenUnavailable = "reduce" }: { whenUnavailable?: "reduce" | "deny" } = {},
): Promise<Result> {
  const supabase = getSupabaseServerClient();
  if (!supabase) return memoryLimit(key, limit, windowMs);

  const unavailable = (code?: string): Result => {
    reportOutage(code);
    return whenUnavailable === "deny" ? { allowed: false, remaining: 0 } : memoryLimit(key, Math.ceil(limit / 2), windowMs);
  };

  try {
    const { data, error } = await supabase.rpc("consume_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_window_ms: windowMs,
    });
    if (error || typeof data !== "number") return unavailable(error?.code);
    return data < 0 ? { allowed: false, remaining: 0 } : { allowed: true, remaining: data };
  } catch {
    return unavailable();
  }
}
