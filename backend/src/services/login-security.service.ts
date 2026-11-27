import crypto from 'crypto';
import nodemailer from 'nodemailer';
import prisma from '../lib/prisma';

export const LOCKOUT_WINDOW_MINUTES = 15;
export const LOCKOUT_THRESHOLD = 5;
export const TURNSTILE_THRESHOLD = 3;
export const DELAY_THRESHOLD = 4;
export const DELAY_MS = 2000;
export const RETENTION_DAYS = 90;

// Secondary email-wide rate limit across all IPs (mitigates distributed IP rotation without locking out real users)
export const EMAIL_WIDE_WINDOW_MINUTES = 60;
export const EMAIL_WIDE_TURNSTILE_THRESHOLD = 20;

// Cloudflare official "Always Passes" test secret key and widget dummy token (used ONLY when TURNSTILE_SECRET_KEY is unset)
const CLOUDFLARE_TEST_SECRET_KEY = '1x0000000000000000000000000000000AA';
const CLOUDFLARE_TEST_DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TURNSTILE_REPLAY_TTL_MS = 5 * 60 * 1000;

let warnedMissingTurnstileSecret = false;
let warnedMissingSmtp = false;

// In-memory replay guard storing only SHA-256 hashes of verified tokens (never raw tokens)
const usedTurnstileTokens = new Map<string, number>();

// Alert deduplication window (at most 1 alert email per admin per 15-minute window)
const recentAdminAlerts = new Map<string, number>();

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function pruneExpiredMap(map: Map<string, number>, nowMs: number, maxSize: number) {
  for (const [k, exp] of map.entries()) {
    if (exp <= nowMs) map.delete(k);
  }
  while (map.size > maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

/**
 * Checks on the server whether the given user holds an admin/head role.
 * Never exposed in public HTTP responses.
 */
export function isAdminOrHeadUser(
  user: { role?: string | null; secondaryRoles?: string[] | null } | null | undefined
): boolean {
  if (!user) return false;
  const primary = user.role?.toUpperCase();
  if (primary === 'SUPER_ADMIN' || primary === 'SCHOOL_ADMIN') {
    return true;
  }
  if (Array.isArray(user.secondaryRoles)) {
    return user.secondaryRoles.some((r) => {
      const upper = r.toUpperCase();
      return upper === 'SUPER_ADMIN' || upper === 'SCHOOL_ADMIN';
    });
  }
  return false;
}

export interface ReserveAttemptResult {
  action: 'LOCKED' | 'REQUIRE_TURNSTILE' | 'PROCEED';
  attemptId?: string;
  recentFails: number;
  emailWideFails: number;
  requiresTurnstile: boolean;
  requiresDelay: boolean;
}

/**
 * Atomically checks fail counts and reserves a failed attempt slot inside a per-(email, ip)
 * PostgreSQL advisory-locked transaction so parallel bursts cannot race past the 5-attempt limit.
 */
export async function reserveLoginAttempt(params: {
  normalizedEmail: string;
  ipAddress: string;
  isAdmin: boolean;
  hasTurnstileToken: boolean;
}): Promise<ReserveAttemptResult> {
  const { normalizedEmail, ipAddress, isAdmin, hasTurnstileToken } = params;
  const now = new Date();
  const windowStart = new Date(now.getTime() - LOCKOUT_WINDOW_MINUTES * 60 * 1000);
  const emailWideStart = new Date(now.getTime() - EMAIL_WIDE_WINDOW_MINUTES * 60 * 1000);
  const lockKey = `${normalizedEmail}|${ipAddress}`;

  return prisma.$transaction(async (tx) => {
    // Serialize concurrent attempts for the exact same (email, ip) pair at the database level
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;

    const lastSuccess = await tx.loginAttempt.findFirst({
      where: {
        email: normalizedEmail,
        ipAddress,
        success: true,
        attemptedAt: { gte: windowStart },
      },
      orderBy: { attemptedAt: 'desc' },
      select: { attemptedAt: true },
    });

    const recentFails = await tx.loginAttempt.count({
      where: {
        email: normalizedEmail,
        ipAddress,
        success: false,
        attemptedAt: lastSuccess ? { gt: lastSuccess.attemptedAt } : { gte: windowStart },
      },
    });

    const emailWideFails = await tx.loginAttempt.count({
      where: {
        email: normalizedEmail,
        success: false,
        attemptedAt: { gte: emailWideStart },
      },
    });

    if (!isAdmin && recentFails >= LOCKOUT_THRESHOLD) {
      await tx.loginAttempt.create({
        data: {
          email: normalizedEmail,
          ipAddress,
          success: false,
          attemptedAt: now,
        },
      });
      return {
        action: 'LOCKED',
        recentFails,
        emailWideFails,
        requiresTurnstile: true,
        requiresDelay: false,
      };
    }

    const requiresTurnstile =
      recentFails >= TURNSTILE_THRESHOLD || emailWideFails >= EMAIL_WIDE_TURNSTILE_THRESHOLD;
    const requiresDelay = recentFails >= DELAY_THRESHOLD;

    if (requiresTurnstile && !hasTurnstileToken) {
      return {
        action: 'REQUIRE_TURNSTILE',
        recentFails,
        emailWideFails,
        requiresTurnstile: true,
        requiresDelay,
      };
    }

    // Reserve failure row atomically BEFORE expensive bcrypt comparison
    const created = await tx.loginAttempt.create({
      data: {
        email: normalizedEmail,
        ipAddress,
        success: false,
        attemptedAt: now,
      },
      select: { id: true },
    });

    return {
      action: 'PROCEED',
      attemptId: created.id,
      recentFails,
      emailWideFails,
      requiresTurnstile,
      requiresDelay,
    };
  });
}

/**
 * Promotes a pre-reserved login_attempts row to success=true, effectively resetting
 * the failure window for that (email, ip) pair.
 */
export async function markAttemptSucceeded(attemptId: string): Promise<void> {
  await prisma.loginAttempt.update({
    where: { id: attemptId },
    data: { success: true },
  });
}

/**
 * Counts recent failed login attempts for an email + IP pair in the last 15 minutes.
 */
export async function countRecentFailedAttempts(
  normalizedEmail: string,
  ipAddress: string,
  now: Date = new Date()
): Promise<number> {
  const windowStart = new Date(now.getTime() - LOCKOUT_WINDOW_MINUTES * 60 * 1000);

  const lastSuccess = await prisma.loginAttempt.findFirst({
    where: {
      email: normalizedEmail,
      ipAddress,
      success: true,
      attemptedAt: { gte: windowStart },
    },
    orderBy: { attemptedAt: 'desc' },
    select: { attemptedAt: true },
  });

  return prisma.loginAttempt.count({
    where: {
      email: normalizedEmail,
      ipAddress,
      success: false,
      attemptedAt: lastSuccess
        ? { gt: lastSuccess.attemptedAt }
        : { gte: windowStart },
    },
  });
}

/**
 * Verifies a Cloudflare Turnstile token strictly on the server with replay protection.
 * Falls back to Cloudflare's official test secret only when TURNSTILE_SECRET_KEY is unset.
 */
export async function verifyTurnstileToken(
  token: string | undefined | null,
  ipAddress: string
): Promise<boolean> {
  if (!token || typeof token !== 'string' || !token.trim()) {
    return false;
  }

  const trimmed = token.trim();
  const configuredSecret = process.env.TURNSTILE_SECRET_KEY?.trim();
  const usingTestSecret = !configuredSecret || configuredSecret === CLOUDFLARE_TEST_SECRET_KEY;
  const secret = configuredSecret || CLOUDFLARE_TEST_SECRET_KEY;

  if (usingTestSecret && !warnedMissingTurnstileSecret) {
    warnedMissingTurnstileSecret = true;
    console.warn(
      '[LoginSecurity] TURNSTILE_SECRET_KEY is not set; using Cloudflare official test secret key. Set real Turnstile keys before production launch.'
    );
  }

  // Under Cloudflare's test secret, reject arbitrary made-up strings so fake tokens fail verification.
  if (usingTestSecret && trimmed !== CLOUDFLARE_TEST_DUMMY_TOKEN) {
    return false;
  }

  // Enforce single-use replay guard on non-dummy tokens (hash only, never store raw token)
  const nowMs = Date.now();
  pruneExpiredMap(usedTurnstileTokens, nowMs, 5000);
  const tokenHash = crypto.createHash('sha256').update(trimmed).digest('hex');
  if (!usingTestSecret && usedTurnstileTokens.has(tokenHash)) {
    return false;
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: trimmed,
    });
    if (ipAddress && ipAddress !== 'unknown') {
      body.set('remoteip', ipAddress);
    }

    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) {
      console.warn(`[LoginSecurity] Turnstile verification HTTP ${response.status}`);
      return false;
    }

    const result = (await response.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (!result.success) {
      console.warn('[LoginSecurity] Turnstile verification failed:', result['error-codes'] || []);
      return false;
    }

    if (!usingTestSecret) {
      usedTurnstileTokens.set(tokenHash, nowMs + TURNSTILE_REPLAY_TTL_MS);
    }
    return true;
  } catch (err: any) {
    console.error('[LoginSecurity] Turnstile verification request error:', err?.message || err);
    return false;
  }
}

/**
 * Sends a security alert email to admin/head accounts AT MOST ONCE per 15-minute window
 * once failed attempts reach TURNSTILE_THRESHOLD (3 fails).
 */
export async function sendAdminFailedLoginAlert(params: {
  user: { id: string; email: string; name: string; role: string; schoolId: string | null };
  ipAddress: string;
  failCount: number;
}): Promise<void> {
  const { user, ipAddress, failCount } = params;

  if (failCount < TURNSTILE_THRESHOLD) return;

  const nowMs = Date.now();
  pruneExpiredMap(recentAdminAlerts, nowMs, 1000);
  const cooldownExpiry = recentAdminAlerts.get(user.id);
  if (cooldownExpiry && cooldownExpiry > nowMs) {
    return;
  }

  // Reserve cooldown synchronously to prevent duplicate emails during parallel bursts
  recentAdminAlerts.set(user.id, nowMs + LOCKOUT_WINDOW_MINUTES * 60 * 1000);

  try {
    const setting = user.schoolId
      ? await prisma.schoolSetting.findFirst({
          where: { schoolId: user.schoolId },
          include: { school: { select: { name: true } } },
        })
      : null;

    const host = setting?.smtpHost || process.env.SMTP_HOST;
    const port = setting?.smtpPort || (process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 465);
    const secure = setting?.smtpHost
      ? (setting.smtpSsl ?? true)
      : process.env.SMTP_SECURE
        ? process.env.SMTP_SECURE === 'true'
        : port === 465;
    const authUser = setting?.smtpEmail || process.env.SMTP_USER;
    const authPass = setting?.smtpPassword || process.env.SMTP_PASS;
    const fromAddress =
      setting?.smtpEmail ||
      process.env.SMTP_FROM ||
      process.env.SMTP_USER;

    if (!host || !authUser || !authPass || !fromAddress) {
      if (!warnedMissingSmtp) {
        warnedMissingSmtp = true;
        console.warn(
          `[LoginSecurity] Failed login alert for admin ${user.email} (${failCount} fails from IP ${ipAddress}) not emailed: no SchoolSetting SMTP or SMTP_* env vars configured.`
        );
      }
      return;
    }

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user: authUser, pass: authPass },
    });

    const schoolLabel = (setting as any)?.school?.name || 'ACADEX Platform';
    const timestamp = new Date().toISOString();

    await transporter.sendMail({
      from: `"${schoolLabel} Security" <${fromAddress}>`,
      to: user.email,
      subject: `Security Alert: Repeated Failed Login Attempts on Your ${schoolLabel} Account`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
          <div style="background: #991b1b; color: white; padding: 20px 24px;">
            <h2 style="margin: 0;">Security Alert: Repeated Failed Login Attempts</h2>
            <p style="margin: 4px 0 0; opacity: 0.9;">${schoolLabel}</p>
          </div>
          <div style="padding: 24px; color: #1e293b; line-height: 1.6;">
            <p>Hello ${user.name || 'Administrator'},</p>
            <p>We detected repeated failed login attempts (<strong>${failCount}+</strong>) for your account within the last ${LOCKOUT_WINDOW_MINUTES} minutes.</p>
            <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
              <tr><td style="padding: 6px 0; color: #64748b; width: 140px;"><strong>Account:</strong></td><td>${user.email}</td></tr>
              <tr><td style="padding: 6px 0; color: #64748b;"><strong>Source IP:</strong></td><td>${ipAddress}</td></tr>
              <tr><td style="padding: 6px 0; color: #64748b;"><strong>Time (UTC):</strong></td><td>${timestamp}</td></tr>
            </table>
            <p>Your account remains accessible with Cloudflare Turnstile verification so you are not locked out of administration. If this was not you, consider rotating your password immediately.</p>
          </div>
        </div>
      `,
    });
  } catch (err: any) {
    console.warn('[LoginSecurity] Failed to send admin security alert email:', err?.message || err);
  }
}

/**
 * Deletes login_attempts records older than the retention window (90 days by default).
 */
export async function cleanupOldLoginAttempts(retentionDays: number = RETENTION_DAYS): Promise<number> {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  const result = await prisma.loginAttempt.deleteMany({
    where: {
      attemptedAt: { lt: cutoff },
    },
  });
  return result.count;
}
