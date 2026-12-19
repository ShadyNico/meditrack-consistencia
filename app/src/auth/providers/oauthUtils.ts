import { createHash, randomBytes } from 'node:crypto';

/** URL-safe random string (used for state, nonce and the PKCE code_verifier). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** PKCE (RFC 7636): code_challenge = BASE64URL(SHA-256(code_verifier)). */
export function pkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

/** Data generated before redirecting to the provider and checked again in the callback. */
export interface PendingAuthorization {
  provider: string;
  /** CSRF protection: the callback must return exactly this value. */
  state: string;
  /** Replay protection for ID tokens (OpenID Connect only). */
  nonce: string;
  /** PKCE secret; only its hash travels through the browser. */
  codeVerifier: string;
  createdAt: number;
}

export function newPendingAuthorization(provider: string): PendingAuthorization {
  return { provider, state: randomToken(), nonce: randomToken(), codeVerifier: randomToken(48), createdAt: Date.now() };
}

/** Error raised during an OAuth/OIDC flow; the message is safe to show to the user. */
export class OAuthFlowError extends Error {
  constructor(message: string, public readonly details?: unknown) {
    super(message);
    this.name = 'OAuthFlowError';
  }
}

/** POST application/x-www-form-urlencoded and parse the JSON answer (token endpoints). */
export async function postForm(url: string, form: Record<string, string>, headers: Record<string, string> = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', ...headers },
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || body.error) {
    throw new OAuthFlowError(`Token endpoint rejected the request: ${String(body.error_description ?? body.error ?? res.status)}`, body);
  }
  return body;
}

/** Masks a token so it can be shown as evidence without exposing it. */
export function maskToken(token: string | null | undefined): string | null {
  if (!token) return null;
  return token.length <= 16 ? '****' : `${token.slice(0, 8)}…${token.slice(-6)} (${token.length} chars)`;
}
