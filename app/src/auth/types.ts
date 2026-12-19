import type { AppRole } from './permissions';

/** Identity providers supported by MediTrack. "demo" = seeded users (development only). */
export type ProviderName = 'google' | 'github' | 'auth0' | 'demo';

/** Normalized profile returned by any identity provider after a successful login. */
export interface ExternalProfile {
  provider: ProviderName;
  /** Stable user id at the provider (Google/Auth0 "sub", GitHub numeric id). */
  subject: string;
  name: string;
  email: string | null;
  emailVerified: boolean | null;
  picture: string | null;
  /** Provider-specific login handle (GitHub login, demo username...). */
  login: string | null;
  /** Raw claims or API response, kept only in the server-side session for the evidence view. */
  raw: Record<string, unknown>;
}

/** Tokens obtained from the provider. They never leave the server except the Auth0 API token. */
export interface ProviderTokens {
  accessToken: string | null;
  idToken: string | null;
  tokenType: string | null;
  scope: string | null;
  expiresIn: number | null;
}

/** User stored in the session after login (server side only, the browser keeps an opaque cookie). */
export interface SessionUser {
  /** "<provider>|<subject>", the same format Auth0 uses for "sub". */
  userKey: string;
  provider: ProviderName;
  username: string;
  name: string;
  email: string | null;
  picture: string | null;
  role: AppRole;
  /** Random login-session id placed in every local JWT ("sid" claim); revoked on logout. */
  loginSessionId: string;
  authenticatedAt: string;
}

/** Authenticated caller of a protected API endpoint, built only from a verified token. */
export interface Principal {
  sub: string;
  username: string;
  name: string | null;
  email: string | null;
  role: AppRole | null;
  permissions: string[];
  /** Who signed the token that was accepted. */
  tokenSource: 'local' | 'auth0';
  provider: ProviderName | 'auth0-api';
  claims: Record<string, unknown>;
}
