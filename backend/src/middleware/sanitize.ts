import { Request, Response, NextFunction } from 'express';

const SKIP_KEYS = new Set([
  'password',
  'currentPassword',
  'newPassword',
  'confirmPassword',
  'smtpPassword',
  'token',
  'turnstileToken',
  'whatsAppApiKey',
  'paynowMerchantKey'
]);

const SQLI_PATTERNS: RegExp[] = [
  /(\bUNION\b\s+(\bALL\b\s+)?\bSELECT\b)/i,
  /(;\s*(DROP|TRUNCATE|ALTER)\s+(TABLE|DATABASE|SCHEMA)\b)/i,
  /('\s*(OR|AND)\s+['"]?\d+['"]?\s*=\s*['"]?\d+)/i,
  /(\bEXEC(\s|\+)+(s|x)p\w+)/i,
  /(\b(pg_sleep|benchmark|waitfor\s+delay)\s*\()/i
];

function containsSqli(value: string): boolean {
  if (value.startsWith('data:')) return false;
  return SQLI_PATTERNS.some((pattern) => pattern.test(value));
}

function sanitizeString(value: string): string {
  if (value.startsWith('data:')) return value;
  return value
    .replace(/\0/g, '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/javascript\s*:/gi, '');
}

function sanitizeValue(val: unknown, key?: string): { sanitized: unknown; blocked: boolean } {
  if (key && SKIP_KEYS.has(key)) {
    return { sanitized: val, blocked: false };
  }

  if (typeof val === 'string') {
    if (containsSqli(val)) {
      return { sanitized: val, blocked: true };
    }
    return { sanitized: sanitizeString(val), blocked: false };
  }

  if (Array.isArray(val)) {
    const next: unknown[] = [];
    for (const item of val) {
      const res = sanitizeValue(item);
      if (res.blocked) return { sanitized: val, blocked: true };
      next.push(res.sanitized);
    }
    return { sanitized: next, blocked: false };
  }

  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      const res = sanitizeValue(v, k);
      if (res.blocked) return { sanitized: val, blocked: true };
      next[k] = res.sanitized;
    }
    return { sanitized: next, blocked: false };
  }

  return { sanitized: val, blocked: false };
}

export function sanitizeInput(req: Request, res: Response, next: NextFunction) {
  try {
    if (req.body && typeof req.body === 'object') {
      const bodyRes = sanitizeValue(req.body);
      if (bodyRes.blocked) {
        return res.status(400).json({ error: 'Potentially unsafe input detected and blocked.' });
      }
      req.body = bodyRes.sanitized;
    }

    if (req.query && typeof req.query === 'object') {
      const queryRes = sanitizeValue(req.query);
      if (queryRes.blocked) {
        return res.status(400).json({ error: 'Potentially unsafe query parameter detected and blocked.' });
      }
      Object.assign(req.query, queryRes.sanitized as Record<string, unknown>);
    }

    if (req.params && typeof req.params === 'object') {
      const paramsRes = sanitizeValue(req.params);
      if (paramsRes.blocked) {
        return res.status(400).json({ error: 'Potentially unsafe path parameter detected and blocked.' });
      }
      Object.assign(req.params, paramsRes.sanitized as Record<string, unknown>);
    }

    next();
  } catch {
    next();
  }
}

