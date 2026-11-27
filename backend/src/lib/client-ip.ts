import { Request } from 'express';

/**
 * Normalizes IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 -> 127.0.0.1)
 * and trims whitespace so rate-limit and lockout keys match consistently.
 */
export function normalizeIp(rawIp: string | undefined | null): string {
  if (!rawIp) return 'unknown';
  let ip = rawIp.trim();
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  if (ip === '::1') {
    return '127.0.0.1';
  }
  return ip || 'unknown';
}

/**
 * Resolves the Express `trust proxy` setting from `TRUST_PROXY` env var.
 * Supports: 'false'/unset -> false, '1' -> 1, 'true' -> false (avoid unsafe blanket trust),
 * numeric hop count -> number, or explicit proxy preset ('nginx' | 'cloudflare' | 'vercel' -> 1).
 */
export function resolveTrustProxySetting(): boolean | number | string {
  const raw = (process.env.TRUST_PROXY || '').trim().toLowerCase();
  if (!raw || raw === 'false' || raw === '0') {
    return false;
  }
  if (raw === 'nginx' || raw === 'cloudflare' || raw === 'vercel') {
    return 1;
  }
  const parsed = Number(raw);
  if (Number.isInteger(parsed) && parsed > 0) {
    return parsed;
  }
  return false;
}

/**
 * Extracts the real client IP using only headers trusted for the configured host/proxy.
 *
 * Why this choice:
 * - Never blindly trusts the first `x-forwarded-for` entry, because clients can spoof that header.
 * - When `TRUST_PROXY` is unset/false (direct Express server / local dev), ignores ALL proxy headers
 *   and reads `req.socket.remoteAddress` directly so spoofed headers have zero effect.
 * - When `TRUST_PROXY=cloudflare`, prefers `cf-connecting-ip` (set by Cloudflare edge), then `x-real-ip`.
 * - When `TRUST_PROXY=vercel`, prefers `x-real-ip` / `x-vercel-forwarded-for` (set by Vercel edge).
 * - When `TRUST_PROXY=nginx` or a trusted hop count (e.g. `1`), prefers `x-real-ip` (overwritten by
 *   Nginx `proxy_set_header X-Real-IP $remote_addr`), falling back to Express's trusted `req.ip`.
 */
export function getClientIp(req: Request): string {
  const proxyMode = (process.env.TRUST_PROXY || '').trim().toLowerCase();

  if (!proxyMode || proxyMode === 'false' || proxyMode === '0') {
    return normalizeIp(req.socket?.remoteAddress || req.ip);
  }

  if (proxyMode === 'cloudflare') {
    const cfIp = req.headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) {
      return normalizeIp(cfIp);
    }
  }

  if (proxyMode === 'vercel') {
    const vercelIp = req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'];
    if (typeof vercelIp === 'string' && vercelIp.trim()) {
      return normalizeIp(vercelIp.split(',')[0]);
    }
  }

  // Nginx overwrites X-Real-IP with $remote_addr; fall back to Express req.ip (never raw XFF[0])
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return normalizeIp(realIp);
  }

  return normalizeIp(req.ip || req.socket?.remoteAddress);
}

