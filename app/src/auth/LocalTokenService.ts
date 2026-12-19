import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import type { AuthConfig } from '../config';
import { permissionsForRole, isAppRole } from './permissions';
import type { Principal, SessionUser } from './types';

/** Claims of a MediTrack access token (registered claims + private claims). */
export interface LocalClaims extends JWTPayload {
  name: string;
  email: string | null;
  picture: string | null;
  preferred_username: string;
  idp: string;
  role: string;
  permissions: string[];
  sid: string;
}

export interface IssuedToken {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  expiresAt: string;
}

/**
 * Issues and verifies the JWTs signed by MediTrack itself (HS256, shared secret).
 *
 * After a Google, GitHub, Auth0 or demo login the user has a server-side session;
 * the browser exchanges that session for a short-lived access token (GET /auth/token)
 * and sends it to the API as "Authorization: Bearer <jwt>". The API is stateless
 * except for one deny-list lookup (logout revocation).
 */
export class LocalTokenService {
  private readonly key: Uint8Array;

  constructor(
    private readonly cfg: AuthConfig['jwt'],
    private readonly isSessionRevoked: (sid: string) => Promise<boolean>,
  ) {
    this.key = new TextEncoder().encode(cfg.secret);
  }

  get issuer() {
    return this.cfg.issuer;
  }

  async issue(user: SessionUser, ttlSeconds = this.cfg.ttlSeconds): Promise<IssuedToken> {
    const ttl = Math.max(1, Math.min(ttlSeconds, this.cfg.ttlSeconds));
    const now = Math.floor(Date.now() / 1000);
    const claims: LocalClaims = {
      name: user.name,
      email: user.email,
      picture: user.picture,
      preferred_username: user.username,
      idp: user.provider,
      role: user.role,
      permissions: permissionsForRole(user.role),
      sid: user.loginSessionId,
    };
    const accessToken = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(user.userKey) // sub: who the token is about
      .setIssuer(this.cfg.issuer) // iss: who created and signed it
      .setAudience(this.cfg.audience) // aud: which API must accept it
      .setIssuedAt(now) // iat
      .setNotBefore(now) // nbf
      .setExpirationTime(now + ttl) // exp
      .setJti(randomUUID()) // jti: unique token id (traceability)
      .sign(this.key);
    return { accessToken, tokenType: 'Bearer', expiresIn: ttl, expiresAt: new Date((now + ttl) * 1000).toISOString() };
  }

  /**
   * Security checks performed before a local JWT is accepted:
   *  1. structure (3 Base64URL parts) and "alg" restricted to HS256 (blocks "alg":"none" and algorithm confusion);
   *  2. HMAC-SHA256 signature recomputed with the server secret;
   *  3. "exp" and "nbf" against the clock (with a small tolerance), "iat" present;
   *  4. "iss" equal to this server and "aud" equal to this API;
   *  5. required claims ("sub", "sid", "jti", "role") and a known role;
   *  6. login session not revoked by a logout.
   * jose throws a specific error for each failure (see describeJwtError).
   */
  async verify(token: string): Promise<Principal> {
    const { payload } = await jwtVerify<LocalClaims>(token, this.key, {
      algorithms: ['HS256'],
      issuer: this.cfg.issuer,
      audience: this.cfg.audience,
      clockTolerance: this.cfg.clockToleranceSeconds,
      requiredClaims: ['sub', 'iat', 'exp', 'jti', 'sid'],
      typ: 'JWT',
    });
    if (!isAppRole(payload.role)) throw new TokenRejectedError('invalid_token', 'Unknown role claim');
    if (await this.isSessionRevoked(payload.sid)) {
      throw new TokenRejectedError('invalid_token', 'Token belongs to a session that was closed (logout)');
    }
    return {
      sub: payload.sub!,
      username: payload.preferred_username,
      name: payload.name,
      email: payload.email,
      role: payload.role,
      // Permissions are recomputed from the role instead of trusting the list blindly.
      permissions: permissionsForRole(payload.role),
      tokenSource: 'local',
      provider: payload.idp as Principal['provider'],
      claims: payload,
    };
  }
}

/** Token rejected for a reason that the client is allowed to know (RFC 6750 error codes). */
export class TokenRejectedError extends Error {
  constructor(
    public readonly oauthError: 'invalid_token' | 'invalid_request',
    message: string,
  ) {
    super(message);
    this.name = 'TokenRejectedError';
  }
}

/** Translates jose errors into short explanations used in the 401 response and the evidence. */
export function describeJwtError(err: unknown): string {
  const code = (err as { code?: string }).code;
  const claim = (err as { claim?: string }).claim;
  switch (code) {
    case 'ERR_JWT_EXPIRED':
      return 'Token expired ("exp" is in the past)';
    case 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED':
      return 'Invalid signature: the header or payload was modified, or the token was signed with another key';
    case 'ERR_JWT_CLAIM_VALIDATION_FAILED':
      return `Claim validation failed: "${claim}" (${(err as Error).message})`;
    case 'ERR_JOSE_ALG_NOT_ALLOWED':
      return 'Signing algorithm not allowed (only the expected algorithm is accepted; "none" is always rejected)';
    case 'ERR_JWS_INVALID':
    case 'ERR_JWT_INVALID':
      return 'Malformed token (it is not a valid compact JWS)';
    case 'ERR_JWKS_NO_MATCHING_KEY':
      return 'No key in the identity provider JWKS matches the token "kid"';
    default:
      return err instanceof Error ? err.message : 'Invalid token';
  }
}
