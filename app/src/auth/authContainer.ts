import type pg from 'pg';
import type { AuthConfig } from '../config';
import type { UserDirectory } from '../contracts/repositories';
import { PgFederatedUserRepository } from '../repositories/PgFederatedUserRepository';
import { PgRevokedSessionRepository } from '../repositories/PgRevokedSessionRepository';
import { Auth0TokenVerifier } from './Auth0TokenVerifier';
import { AuthService } from './AuthService';
import { LocalTokenService } from './LocalTokenService';
import { GitHubProvider } from './providers/GitHubProvider';
import type { IdentityProvider } from './providers/IdentityProvider';
import { OidcProvider } from './providers/OidcProvider';

/**
 * Composition root of the authentication module. A provider is enabled only when
 * its credentials are present in the environment, so the app still runs (with the
 * remaining providers) when, for example, GitHub is not configured.
 */
export function buildAuth(cfg: AuthConfig, pool: pg.Pool, demoUsers: UserDirectory) {
  const callback = (name: string) => `${cfg.baseUrl}/auth/${name}/callback`;
  const providers = new Map<string, IdentityProvider>();

  if (cfg.google.clientId && cfg.google.clientSecret) {
    providers.set(
      'google',
      new OidcProvider({
        name: 'google',
        displayName: 'Google',
        issuerUrl: 'https://accounts.google.com',
        extraIssuers: ['accounts.google.com'],
        clientId: cfg.google.clientId,
        clientSecret: cfg.google.clientSecret,
        redirectUri: callback('google'),
        scope: 'openid email profile',
        extraAuthParams: { prompt: 'select_account' },
        revokeOnLogout: true,
      }),
    );
  }

  if (cfg.github.clientId && cfg.github.clientSecret) {
    providers.set('github', new GitHubProvider(cfg.github.clientId, cfg.github.clientSecret, callback('github')));
  }

  const auth0Enabled = Boolean(cfg.auth0.domain && cfg.auth0.clientId && cfg.auth0.clientSecret);
  if (auth0Enabled) {
    providers.set(
      'auth0',
      new OidcProvider({
        name: 'auth0',
        displayName: 'Auth0',
        issuerUrl: `https://${cfg.auth0.domain}/`,
        clientId: cfg.auth0.clientId,
        clientSecret: cfg.auth0.clientSecret,
        redirectUri: callback('auth0'),
        scope: 'openid profile email',
        // "audience" makes Auth0 return a JWT access token for the MediTrack API instead of an opaque one.
        extraAuthParams: cfg.auth0.audience ? { audience: cfg.auth0.audience } : {},
        logoutUrlBuilder: (returnTo) =>
          `https://${cfg.auth0.domain}/v2/logout?${new URLSearchParams({ client_id: cfg.auth0.clientId, returnTo })}`,
      }),
    );
  }

  const federated = new PgFederatedUserRepository(pool);
  const revoked = new PgRevokedSessionRepository(pool);
  const tokens = new LocalTokenService(cfg.jwt, (sid) => revoked.isRevoked(sid));
  const auth0Verifier = cfg.auth0.domain && cfg.auth0.audience ? new Auth0TokenVerifier(cfg.auth0, cfg.jwt.clockToleranceSeconds, (fp) => revoked.isRevoked(fp)) : null;
  const authService = new AuthService(cfg, federated, demoUsers, revoked);

  return { providers, federated, tokens, auth0Verifier, authService };
}
