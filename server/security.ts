import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from './config.ts';
import type { UserRecord, UserRole } from './types.ts';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  requestId: string;
  user?: UserRecord;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signJwt(
  payload: Omit<JwtPayload, 'iat' | 'exp'>,
  secret: string,
  expiresInSeconds: number,
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = {
    ...payload,
    iat: now,
    exp: now + expiresInSeconds,
  };
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const signingInput = `${header}.${body}`;
  const signature = base64UrlEncode(crypto.createHmac('sha256', secret).update(signingInput).digest());
  return `${signingInput}.${signature}`;
}

export function verifyJwt(token: string, secret: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const signingInput = `${header}.${body}`;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', secret).update(signingInput).digest(),
    );
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(base64UrlDecode(body)) as JwtPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.sub || typeof parsed.exp !== 'number' || parsed.exp <= now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  check(key: string): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const timestamps = (this.hits.get(key) || []).filter((ts) => ts > cutoff);

    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0] ?? now;
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - now);
      this.hits.set(key, timestamps);
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        remaining: 0,
      };
    }

    timestamps.push(now);
    this.hits.set(key, timestamps);
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, this.maxRequests - timestamps.length),
    };
  }

  reset(): void {
    this.hits.clear();
  }
}

export function sendSuccess<T>(
  res: Response,
  statusCode: number,
  data: T,
  requestId: string,
  pagination?: { page: number; limit: number; total: number; total_pages: number },
) {
  return res.status(statusCode).json({
    success: true,
    data,
    meta: {
      request_id: requestId,
      timestamp: new Date().toISOString(),
      ...(pagination ? { pagination } : {}),
    },
  });
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  details?: unknown,
) {
  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
    meta: {
      request_id: requestId,
      timestamp: new Date().toISOString(),
    },
  });
}

export function createAuthMiddleware(
  config: AppConfig,
  findUserById: (id: string) => UserRecord | undefined,
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Missing or invalid Bearer token.', req.requestId);
    }
    const token = authHeader.slice(7).trim();
    const payload = verifyJwt(token, config.jwtSecret);
    if (!payload) {
      return sendError(res, 401, 'INVALID_TOKEN', 'Access token is invalid or expired.', req.requestId);
    }
    const user = findUserById(payload.sub);
    if (!user) {
      return sendError(res, 401, 'USER_NOT_FOUND', 'Authenticated user no longer exists.', req.requestId);
    }
    req.user = user;
    next();
  };
}

export function requireRole(role: UserRole) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Authentication is required.', req.requestId);
    }
    if (req.user.role !== role) {
      return sendError(
        res,
        403,
        'FORBIDDEN',
        `Insufficient permissions. '${role}' role is required for this resource.`,
        req.requestId,
      );
    }
    next();
  };
}

export function logSafeEvent(event: {
  requestId: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  method?: string;
  path?: string;
  status?: number;
  userId?: string;
  durationMs?: number;
}) {
  // Never log raw document content, passwords, tokens, or unmasked PII.
  const payload = {
    ts: new Date().toISOString(),
    level: event.level,
    request_id: event.requestId,
    msg: event.message,
    ...(event.method ? { method: event.method } : {}),
    ...(event.path ? { path: event.path } : {}),
    ...(event.status !== undefined ? { status: event.status } : {}),
    ...(event.userId ? { user_id: event.userId } : {}),
    ...(event.durationMs !== undefined ? { duration_ms: event.durationMs } : {}),
  };
  if (process.env.NODE_ENV !== 'test') {
    console.log(JSON.stringify(payload));
  }
}
