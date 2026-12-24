/**
 * Lớp bảo vệ CORS allowlist & rate-limit nhẹ theo IP cho Cloudflare Worker công khai.
 */

const DEFAULT_ALLOWED_EXACT_ORIGINS = new Set<string>([
  'https://arkparado.github.io',
]);

const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;

export function parseExtraAllowedOrigins(raw?: string): Set<string> {
  const out = new Set<string>();
  if (!raw) return out;
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (trimmed) out.add(trimmed);
  }
  return out;
}

export function isOriginAllowed(origin: string | null, extraAllowedRaw?: string): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (!normalized) return true;
  if (DEFAULT_ALLOWED_EXACT_ORIGINS.has(normalized)) return true;
  if (LOCALHOST_ORIGIN_RE.test(normalized)) return true;
  const extras = parseExtraAllowedOrigins(extraAllowedRaw);
  if (extras.has('*') || extras.has(normalized)) return true;
  return false;
}

export function buildCorsHeaders(
  origin: string | null,
  extraAllowedRaw?: string,
  options?: { allowAnyOrigin?: boolean; crossOriginResource?: boolean },
): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (options?.crossOriginResource) {
    headers['Cross-Origin-Resource-Policy'] = 'cross-origin';
  }

  if (options?.allowAnyOrigin) {
    headers['Access-Control-Allow-Origin'] = '*';
    return headers;
  }

  if (origin && isOriginAllowed(origin, extraAllowedRaw)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  } else if (!origin) {
    headers['Access-Control-Allow-Origin'] = 'https://arkparado.github.io';
  }
  return headers;
}

export function extractClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp;
  const forwarded = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  return 'local-client';
}

export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * Bộ giới hạn tần suất cửa sổ trượt theo khóa (IP + bucket), chạy trong bộ nhớ isolate Worker.
 */
export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly maxKeys: number;

  constructor(maxKeys: number = 2000) {
    this.maxKeys = maxKeys;
  }

  check(
    key: string,
    limit: number,
    windowMs: number,
    nowMs: number = Date.now(),
  ): RateLimitCheckResult {
    const cutoff = nowMs - windowMs;
    const prev = this.hits.get(key);
    const active = prev ? prev.filter((ts) => ts > cutoff) : [];

    if (active.length >= limit) {
      this.hits.set(key, active);
      const oldest = active[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      return { allowed: false, remaining: 0, retryAfterSec };
    }

    active.push(nowMs);
    this.hits.set(key, active);

    if (this.hits.size > this.maxKeys) {
      this.prune(cutoff);
    }

    return {
      allowed: true,
      remaining: Math.max(0, limit - active.length),
      retryAfterSec: 0,
    };
  }

  private prune(cutoff: number): void {
    for (const [k, list] of this.hits.entries()) {
      const kept = list.filter((ts) => ts > cutoff);
      if (kept.length === 0) {
        this.hits.delete(k);
      } else {
        this.hits.set(k, kept);
      }
    }
    // Nếu vẫn vượt ngưỡng sau khi dọn hết khóa hết hạn, loại bớt khóa cũ nhất
    while (this.hits.size > this.maxKeys) {
      const firstKey = this.hits.keys().next().value;
      if (firstKey === undefined) break;
      this.hits.delete(firstKey);
    }
  }
}
