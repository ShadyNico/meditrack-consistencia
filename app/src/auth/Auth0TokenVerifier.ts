import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import type { AuthConfig } from '../config';
import { TokenRejectedError } from './LocalTokenService';
import type { Principal } from './types';

/** Auth0 access tokens carry no "sid", so the deny-list stores the SHA-256 of the token (never the token). */
export function tokenFingerprint(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Validates access tokens issued by Auth0 for the MediTrack API (resource server role).
 *
 * Unlike the local tokens, MediTrack does not hold the signing key: Auth0 signs with its
 * private RSA key (RS256) and publishes the public keys at https://<domain>/.well-known/jwks.json.
 * The verifier downloads and caches that JWKS, picks the key by the "kid" header and checks:
 * signature, alg = RS256, iss = https://<domain>/, aud contains the API identifier, exp/nbf.
 * Authorization uses the "permissions" claim (Auth0 RBAC) or, for machine-to-machine tokens, "scope".
 */
export class Auth0TokenVerifier {
  private readonly jwks;
  readonly issuer: string;

  constructor(
    private readonly cfg: AuthConfig['auth0'],
    private readonly clockTolerance: number,
    private readonly isRevoked: (fingerprint: string) => Promise<boolean>,
  ) {
    this.issuer = `https://${cfg.domain}/`;
    this.jwks = createRemoteJWKSet(new URL(`${this.issuer}.well-known/jwks.json`), {
      cacheMaxAge: 10 * 60_000, // re-download keys at most every 10 minutes (key rotation)
      cooldownDuration: 30_000,
    });
  }

  async verify(token: string): Promise<Principal> {
    const { payload } = await jwtVerify<JWTPayload & { permissions?: string[]; scope?: string }>(token, this.jwks, {
      algorithms: ['RS256'],
      issuer: this.issuer,
      audience: this.cfg.audience,
      clockTolerance: this.clockTolerance,
      requiredClaims: ['sub', 'iat', 'exp'],
    });
    if (await this.isRevoked(tokenFingerprint(token))) {
      throw new TokenRejectedError('invalid_token', 'Auth0 token revoked in MediTrack by a logout');
    }
    const permissions = Array.isArray(payload.permissions)
      ? payload.permissions.map(String)
      : typeof payload.scope === 'string'
        ? payload.scope.split(' ').filter((s) => s.includes(':'))
        : [];
    const email = (payload['https://meditrack/email'] as string) ?? null; // optional custom claim added by an Auth0 Action
    return {
      sub: payload.sub!,
      // prescriptions.created_by and audit_log.username are VARCHAR(50)
      username: (email ?? `auth0:${payload.sub}`).slice(0, 50),
      name: (payload['https://meditrack/name'] as string) ?? null,
      email,
      role: null, // the role lives in Auth0; MediTrack only sees the resulting permissions
      permissions,
      tokenSource: 'auth0',
      provider: 'auth0-api',
      claims: payload,
    };
  }
}
