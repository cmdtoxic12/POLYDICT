import { createHash } from "node:crypto";

type RateLimitOptions = {
  bucket: string;
  limit: number;
  windowMs: number;
};

type LocalBucket = { count: number; expiresAt: number };
const localBuckets = new Map<string, LocalBucket>();

function clientAddress(request: Request): string {
  // Vercel sets x-real-ip. The forwarded header is kept for local/proxy setups.
  return request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
}

function response429(retryAfterSeconds: number) {
  return Response.json(
    { error: "Too many requests. Please wait a little and try again.", code: "rate_limited" },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
  );
}

/**
 * Shared fixed-window rate limit. Production requires Upstash so limits are
 * shared across serverless instances; the local map is only for development.
 */
export async function enforceRateLimit(request: Request, options: RateLimitOptions): Promise<Response | null> {
  const now = Date.now();
  const windowStart = Math.floor(now / options.windowMs);
  const addressHash = createHash("sha256").update(clientAddress(request)).digest("hex").slice(0, 32);
  const key = `polydict:limit:${options.bucket}:${addressHash}:${windowStart}`;
  const retryAfter = Math.max(1, Math.ceil(((windowStart + 1) * options.windowMs - now) / 1000));
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (redisUrl && redisToken) {
    try {
      const script = "local count = redis.call('INCR', KEYS[1]); if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); end; return count";
      const result = await fetch(redisUrl, {
        method: "POST",
        headers: { Authorization: `Bearer ${redisToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(["EVAL", script, "1", key, String(options.windowMs)]),
        cache: "no-store",
        signal: AbortSignal.timeout(2500),
      });
      if (!result.ok) throw new Error(`Rate limit store returned ${result.status}`);
      const payload = await result.json() as { result?: unknown };
      if (typeof payload.result !== "number") throw new Error("Rate limit store returned an invalid count");
      return payload.result > options.limit ? response429(retryAfter) : null;
    } catch (error) {
      console.error("Rate limit store unavailable:", error);
      return Response.json({ error: "Request protection is temporarily unavailable. Please try again shortly." }, { status: 503 });
    }
  }

  if (process.env.NODE_ENV === "production") {
    console.error("UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required in production.");
    return Response.json({ error: "Request protection is not configured." }, { status: 503 });
  }

  for (const [bucketKey, bucket] of localBuckets) {
    if (bucket.expiresAt <= now) localBuckets.delete(bucketKey);
  }
  const current = localBuckets.get(key) ?? { count: 0, expiresAt: (windowStart + 1) * options.windowMs };
  current.count += 1;
  localBuckets.set(key, current);
  return current.count > options.limit ? response429(retryAfter) : null;
}
