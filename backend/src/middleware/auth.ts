import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';

const JWT_SECRET = process.env.JWT_SECRET as string;

if (!JWT_SECRET) {
  console.error('CRITICAL ERROR: JWT_SECRET not set in environment. Authentication will fail.');
}

export const AUTH_COOKIE_NAME = 'acadex_token';

export const setAuthCookie = (res: Response, token: string, maxAgeMs: number): void => {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs,
  });
};

export const clearAuthCookie = (res: Response): void => {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });
};

const parseCookieValue = (cookieHeader: string | undefined, name: string): string => {
  if (!cookieHeader) return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return '';
};

// Short-lived in-memory auth verification cache (30s TTL) to prevent N*2 DB queries on parallel requests
interface CachedAuthStatus {
  isLocked: boolean;
  userStatus: string;
  schoolId?: string | null;
  role: string;
  passwordLastChangedMs: number;
  schoolStatus?: string;
  secondaryRoles?: string[];
  sessionValid: boolean;
  cachedAt: number;
}
const authVerificationCache = new Map<string, CachedAuthStatus>();
const AUTH_CACHE_TTL_MS = 30 * 1000;

export const invalidateAuthCache = (userId?: string) => {
  if (!userId) {
    authVerificationCache.clear();
    return;
  }
  for (const key of authVerificationCache.keys()) {
    if (key.startsWith(`${userId}:`)) {
      authVerificationCache.delete(key);
    }
  }
};

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    name: string;
    role: string;
    superAdminRole?: string | null;
    linkedStudentId?: string | null;
    schoolId?: string;
    schoolCode?: string;
    secondaryRoles: string[];
    staffId?: string;
    studentId?: string;
    sessionId?: string;
  };
  uploadCategoryPath?: string;
}

import { tenantStorage } from '../lib/prisma';

/**
 * Middleware: Verifies JWT and attaches decoded user to req.user
 * Wraps the request in a tenant context for automatic Prisma isolation
 */
export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  let token = '';

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else {
    token = parseCookieValue(req.headers.cookie, AUTH_COOKIE_NAME);
  }

  if (!token) {
    res.status(401).json({ error: 'No token provided' });
    return;
  }

  let decoded: AuthRequest['user'] & { iat?: number; isImpersonated?: boolean; impersonatorId?: string };
  try {
    decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as AuthRequest['user'] & { iat?: number; isImpersonated?: boolean; impersonatorId?: string };
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
    return;
  }

  try {
    const cacheKey = `${decoded.id}:${decoded.sessionId || 'nosess'}`;
    const now = Date.now();
    let cached = authVerificationCache.get(cacheKey);

    if (!cached || now - cached.cachedAt > AUTH_CACHE_TTL_MS) {
      const [user, session] = await Promise.all([
        prisma.user.findFirst({
          where: { id: decoded.id },
          select: {
            isLocked: true,
            status: true,
            role: true,
            schoolId: true,
            passwordLastChanged: true,
            secondaryRoles: true,
            school: { select: { status: true } }
          }
        }),
        !decoded.isImpersonated && decoded.sessionId
          ? prisma.userSession.findFirst({ where: { id: decoded.sessionId } })
          : Promise.resolve(null)
      ]);

      if (!user) {
        authVerificationCache.delete(cacheKey);
        res.status(401).json({ error: 'User no longer exists' });
        return;
      }

      const sessionValid = decoded.isImpersonated || !decoded.sessionId
        ? true
        : Boolean(session && session.isValid);

      if (session && session.isValid && now - session.lastActiveAt.getTime() > 5 * 60 * 1000) {
        prisma.userSession.update({ where: { id: session.id }, data: { lastActiveAt: new Date() } }).catch(() => { });
      }

      cached = {
        isLocked: Boolean(user.isLocked),
        userStatus: user.status || 'Active',
        schoolId: user.schoolId,
        role: user.role,
        passwordLastChangedMs: user.passwordLastChanged ? user.passwordLastChanged.getTime() : 0,
        schoolStatus: user.school?.status,
        secondaryRoles: user.secondaryRoles || [],
        sessionValid,
        cachedAt: now
      };
      authVerificationCache.set(cacheKey, cached);
    }

    if (cached.isLocked || cached.userStatus === 'Suspended' || cached.userStatus === 'Deactivated') {
      res.status(401).json({ error: 'Account is locked or suspended' });
      return;
    }
    const normalizedCachedRole = (cached.role || decoded.role || '').toUpperCase();
    if (normalizedCachedRole !== 'SUPER_ADMIN' && !cached.schoolId && !decoded.schoolId) {
      res.status(403).json({ error: 'School context required. Access denied.' });
      return;
    }
    const isBillingRoute = req.originalUrl.startsWith('/api/billing') || req.originalUrl.startsWith('/api/saas-billing');
    if (cached.schoolStatus?.toLowerCase() === 'suspended' && !isBillingRoute) {
      res.status(403).json({ error: 'Account Suspended. Pay Now to Reactivate.', code: 'SCHOOL_SUSPENDED' });
      return;
    }
    if (cached.schoolStatus === 'deleted') {
      res.status(403).json({ error: 'Your school account has been deleted.' });
      return;
    }
    if (decoded.iat && cached.passwordLastChangedMs) {
      const iatMs = decoded.iat * 1000;
      if (iatMs < cached.passwordLastChangedMs - 5000) {
        res.status(401).json({ error: 'Token expired due to password change' });
        return;
      }
    }
    if (!cached.sessionValid) {
      res.status(401).json({ error: 'Session revoked or invalid' });
      return;
    }

    const userSecRoles = (decoded.secondaryRoles && decoded.secondaryRoles.length > 0)
      ? decoded.secondaryRoles
      : (cached.secondaryRoles || []);

    req.user = {
      ...decoded,
      secondaryRoles: userSecRoles
    };

  } catch (dbErr) {
    console.error('[Auth] Database verification error:', dbErr);
    res.status(503).json({ error: 'Authentication service temporarily unavailable' });
    return;
  }

  // Inject the schoolId into the AsyncLocalStorage store for Prisma Enforcement
  if (decoded?.schoolId) {
    tenantStorage.run({ schoolId: decoded.schoolId }, () => next());
  } else {
    next();
  }
};

/**
 * Middleware factory: Checks that req.user has one of the allowed roles
 */
export const requireRole = (...roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthenticated' });
      return;
    }
    const normalize = (s: string) => (s || '').toLowerCase().replace(/[\s_-]+/g, '');
    const normRoles = roles.map(normalize);
    const hasRole = normRoles.includes(normalize(req.user.role));
    const userSecRoles = Array.isArray(req.user.secondaryRoles) ? req.user.secondaryRoles : [];
    const hasSecondaryRole = userSecRoles.some(r =>
      normRoles.includes(normalize(r)) ||
      (normalize(r) === 'studentlibrarian' && normRoles.includes('librarian'))
    );
    if (!hasRole && !hasSecondaryRole) {
      res.status(403).json({ error: `Access denied. Required role: ${roles.join(' or ')}` });
      return;
    }
    next();
  };
};

import { logSecurityViolation } from '../lib/security-logger';

/**
 * Middleware factory: Ensures the logged-in user owns the resource or is an Admin
 * Checks that req.user.id matches req.params[idParam]
 */
export const requireOwnership = (idParam = 'id') => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthenticated' });
    }

    const requestedId = req.params[idParam] as string;
    const userRole = req.user.role;

    // Admins and SuperAdmins can bypass ownership checks
    if (userRole === 'SCHOOL_ADMIN' || userRole === 'SUPER_ADMIN') {
      return next();
    }

    // Check if the IDs match
    if (requestedId !== req.user.id) {
      await logSecurityViolation({
        userId: req.user.id,
        targetId: requestedId,
        resource: 'USER_PROFILE',
        action: 'READ/WRITE',
        schoolId: req.user.schoolId || 'GLOBAL',
        reason: 'Attempted to access restricted record without ownership rights.'
      });
      return res.status(403).json({ error: 'Access denied: You do not own this record' });
    }

    next();
  };
};
