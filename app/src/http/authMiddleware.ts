import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { decodeJwt } from 'jose';
import type { Auth0TokenVerifier } from '../auth/Auth0TokenVerifier';
import { describeJwtError, TokenRejectedError, type LocalTokenService } from '../auth/LocalTokenService';
import type { Permission } from '../auth/permissions';
import type { Principal } from '../auth/types';
import type { AuditWriter } from '../contracts/repositories';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by authenticate() only after the bearer token was fully verified. */
      principal?: Principal;
    }
  }
}

const REALM = 'meditrack-api';

/**
 * 401 Unauthorized: the request has no valid credentials (missing, malformed, expired,
 * tampered, unknown issuer or revoked token). RFC 6750 requires the WWW-Authenticate header.
 */
function unauthorized(res: Response, error: 'invalid_request' | 'invalid_token' | null, description: string): void {
  const challenge = error
    ? `Bearer realm="${REALM}", error="${error}", error_description="${description.replace(/"/g, "'")}"`
    : `Bearer realm="${REALM}"`;
  res
    .status(401)
    .set('WWW-Authenticate', challenge)
    .json({ error: { code: error === null ? 'UNAUTHENTICATED' : error.toUpperCase(), message: description } });
}

/**
 * Authentication middleware for the REST API ("resource server").
 * Accepts only "Authorization: Bearer <JWT>" (cookies are ignored, so the API is not exposed to CSRF).
 * The token is routed by its "iss" claim to the verifier that owns the key:
 *   - MediTrack issuer -> LocalTokenService (HS256, shared secret);
 *   - Auth0 issuer     -> Auth0TokenVerifier (RS256, Auth0 JWKS).
 * Reading "iss" before verification is only used to pick the verifier; nothing is trusted until verify() succeeds.
 */
export function authenticate(local: LocalTokenService, auth0: Auth0TokenVerifier | null): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.header('Authorization');
    if (!header) return unauthorized(res, null, 'Authentication required: send "Authorization: Bearer <access token>"');

    const match = /^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]*)$/.exec(header.trim());
    if (!match) return unauthorized(res, 'invalid_request', 'Authorization header must use the Bearer scheme with a compact JWT');
    const token = match[1];

    let issuer: string | undefined;
    try {
      issuer = decodeJwt(token).iss;
    } catch {
      return unauthorized(res, 'invalid_token', 'Malformed token (it cannot be decoded as a JWT)');
    }

    try {
      if (issuer === local.issuer) {
        req.principal = await local.verify(token);
      } else if (auth0 && issuer === auth0.issuer) {
        req.principal = await auth0.verify(token);
      } else {
        return unauthorized(res, 'invalid_token', `Untrusted token issuer: ${issuer ?? '(missing "iss")'}`);
      }
    } catch (err) {
      const msg = err instanceof TokenRejectedError ? err.message : describeJwtError(err);
      console.log(`[AUTH] ✖ ${req.method} ${req.originalUrl} rejected (401): ${msg}`);
      return unauthorized(res, 'invalid_token', msg);
    }
    next();
  };
}

/**
 * Authorization middleware: 403 Forbidden when the caller IS authenticated but the
 * token does not grant the required permission. It always runs on the backend; the UI
 * hiding a button is only cosmetic.
 */
export function requirePermission(permission: Permission, audit?: AuditWriter): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const p = req.principal;
    if (!p) return unauthorized(res, null, 'Authentication required');
    if (p.permissions.includes(permission)) return next();

    console.log(`[AUTH] ✖ ${p.username} (${p.role ?? p.tokenSource}) lacks "${permission}" for ${req.method} ${req.originalUrl} (403)`);
    await audit
      ?.record({
        eventType: 'ACCESO_DENEGADO',
        username: p.username.slice(0, 50),
        entity: 'api',
        entityId: null,
        outcome: 'DENEGADO',
        detail: { method: req.method, path: req.originalUrl, required: permission, granted: p.permissions, tokenSource: p.tokenSource },
      })
      .catch(() => undefined);
    res
      .status(403)
      .set('WWW-Authenticate', `Bearer realm="${REALM}", error="insufficient_scope", scope="${permission}"`)
      .json({
        error: {
          code: 'INSUFFICIENT_PERMISSIONS',
          message: `The token is valid but does not grant "${permission}"`,
          details: { required: permission, granted: p.permissions, role: p.role },
        },
      });
  };
}

/** Selects the permission by HTTP method: reads need one permission, writes another. */
export function requireByMethod(read: Permission, write: Permission, audit?: AuditWriter): RequestHandler {
  const r = requirePermission(read, audit);
  const w = requirePermission(write, audit);
  return (req, res, next) => (['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? r(req, res, next) : w(req, res, next));
}
