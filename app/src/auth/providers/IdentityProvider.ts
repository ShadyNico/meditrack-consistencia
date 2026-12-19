import type { ExternalProfile, ProviderName, ProviderTokens } from '../types';
import type { PendingAuthorization } from './oauthUtils';

/**
 * Common contract of every external identity provider (Strategy pattern).
 * The auth routes only depend on this interface, so Google, GitHub and Auth0
 * are interchangeable and a new provider does not change the routes (OCP/DIP).
 */
export interface IdentityProvider {
  readonly name: ProviderName;
  readonly displayName: string;
  /** "oidc" = OAuth 2.0 + OpenID Connect (returns an ID token); "oauth2" = plain OAuth 2.0. */
  readonly protocol: 'oidc' | 'oauth2';
  /** Builds the URL of the provider's authorization endpoint (step 1 of the Authorization Code flow). */
  authorizationUrl(pending: PendingAuthorization): Promise<string>;
  /** Exchanges the authorization code for tokens and returns the verified user profile. */
  handleCallback(code: string, pending: PendingAuthorization): Promise<{ profile: ExternalProfile; tokens: ProviderTokens }>;
  /** Revokes the provider token on logout, when the provider supports it. */
  revoke?(tokens: ProviderTokens): Promise<string>;
  /** URL to end the session at the provider too (RP-initiated logout), if any. */
  logoutUrl?(returnTo: string): string | null;
}
