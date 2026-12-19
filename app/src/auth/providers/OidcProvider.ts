import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import type { ExternalProfile, ProviderName, ProviderTokens } from '../types';
import type { IdentityProvider } from './IdentityProvider';
import { OAuthFlowError, pkceChallenge, postForm, type PendingAuthorization } from './oauthUtils';

interface DiscoveryDocument {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
  jwks_uri: string;
  revocation_endpoint?: string;
  end_session_endpoint?: string;
}

export interface OidcProviderOptions {
  name: ProviderName;
  displayName: string;
  /** Issuer base URL; discovery is read from <issuer>/.well-known/openid-configuration. */
  issuerUrl: string;
  /** Extra accepted "iss" values (Google may emit "accounts.google.com" without https). */
  extraIssuers?: string[];
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scope: string;
  /** Additional authorization parameters (Auth0 "audience", Google "prompt"...). */
  extraAuthParams?: Record<string, string>;
  /** Builds the provider logout URL, if the provider has one. */
  logoutUrlBuilder?: (returnTo: string) => string;
  /** Revoke the access token at the provider's revocation endpoint on logout (Google supports it). */
  revokeOnLogout?: boolean;
}

/**
 * Generic OpenID Connect Relying Party using the Authorization Code flow with PKCE.
 * Used for Google and Auth0. The ID token is validated locally:
 *   signature (provider JWKS, RS256) + iss + aud (= client_id) + exp/iat + nonce.
 */
export class OidcProvider implements IdentityProvider {
  readonly protocol = 'oidc' as const;
  private discovery?: Promise<DiscoveryDocument>;
  private jwks?: ReturnType<typeof createRemoteJWKSet>;

  constructor(private readonly opts: OidcProviderOptions) {}

  get name() {
    return this.opts.name;
  }
  get displayName() {
    return this.opts.displayName;
  }

  /** Lazily downloads (and caches) the provider metadata. */
  private metadata(): Promise<DiscoveryDocument> {
    this.discovery ??= fetch(`${this.opts.issuerUrl.replace(/\/$/, '')}/.well-known/openid-configuration`, {
      signal: AbortSignal.timeout(10_000),
    })
      .then(async (res) => {
        if (!res.ok) throw new OAuthFlowError(`OIDC discovery failed for ${this.displayName} (HTTP ${res.status})`);
        return (await res.json()) as DiscoveryDocument;
      })
      .catch((err) => {
        this.discovery = undefined; // retry on the next login
        throw err;
      });
    return this.discovery;
  }

  async authorizationUrl(pending: PendingAuthorization): Promise<string> {
    const meta = await this.metadata();
    const url = new URL(meta.authorization_endpoint);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.opts.clientId,
      redirect_uri: this.opts.redirectUri,
      scope: this.opts.scope,
      state: pending.state,
      nonce: pending.nonce,
      code_challenge: pkceChallenge(pending.codeVerifier),
      code_challenge_method: 'S256',
      ...this.opts.extraAuthParams,
    }).toString();
    return url.toString();
  }

  async handleCallback(code: string, pending: PendingAuthorization) {
    const meta = await this.metadata();

    // Back-channel request: the client secret and the PKCE verifier never pass through the browser.
    const tokenResponse = await postForm(meta.token_endpoint, {
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.opts.redirectUri,
      client_id: this.opts.clientId,
      client_secret: this.opts.clientSecret,
      code_verifier: pending.codeVerifier,
    });

    const idToken = String(tokenResponse.id_token ?? '');
    if (!idToken) throw new OAuthFlowError(`${this.displayName} did not return an ID token`);
    const claims = await this.verifyIdToken(idToken, pending.nonce);

    const tokens: ProviderTokens = {
      accessToken: (tokenResponse.access_token as string) ?? null,
      idToken,
      tokenType: (tokenResponse.token_type as string) ?? null,
      scope: (tokenResponse.scope as string) ?? null,
      expiresIn: typeof tokenResponse.expires_in === 'number' ? tokenResponse.expires_in : null,
    };

    // The access token is used to call the UserInfo endpoint (OIDC Core §5.3).
    const userInfo = await this.fetchUserInfo(meta, tokens.accessToken);
    if (userInfo && userInfo.sub !== claims.sub) {
      throw new OAuthFlowError('UserInfo "sub" does not match the ID token "sub"');
    }
    const merged: Record<string, unknown> = { ...claims, ...(userInfo ?? {}) };

    const profile: ExternalProfile = {
      provider: this.opts.name,
      subject: String(claims.sub),
      name: String(merged.name ?? merged.nickname ?? merged.email ?? claims.sub),
      email: (merged.email as string) ?? null,
      emailVerified: typeof merged.email_verified === 'boolean' ? merged.email_verified : null,
      picture: (merged.picture as string) ?? null,
      login: (merged.nickname as string) ?? null,
      raw: { idTokenClaims: claims, userInfo },
    };
    return { profile, tokens };
  }

  /** Full ID token validation. Decoding alone would NOT prove who issued it. */
  private async verifyIdToken(idToken: string, expectedNonce: string): Promise<JWTPayload> {
    const meta = await this.metadata();
    this.jwks ??= createRemoteJWKSet(new URL(meta.jwks_uri));
    try {
      const { payload } = await jwtVerify(idToken, this.jwks, {
        issuer: [meta.issuer, ...(this.opts.extraIssuers ?? [])],
        audience: this.opts.clientId,
        algorithms: ['RS256'],
        maxTokenAge: '10 minutes',
        clockTolerance: 5,
      });
      if (payload.nonce !== expectedNonce) throw new OAuthFlowError('ID token nonce mismatch (possible replay)');
      return payload;
    } catch (err) {
      if (err instanceof OAuthFlowError) throw err;
      throw new OAuthFlowError(`Invalid ID token from ${this.displayName}: ${(err as Error).message}`);
    }
  }

  private async fetchUserInfo(meta: DiscoveryDocument, accessToken: string | null) {
    if (!meta.userinfo_endpoint || !accessToken) return null;
    const res = await fetch(meta.userinfo_endpoint, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  }

  async revoke(tokens: ProviderTokens): Promise<string> {
    const meta = await this.metadata();
    if (!this.opts.revokeOnLogout || !meta.revocation_endpoint || !tokens.accessToken) return 'not applicable';
    const res = await fetch(meta.revocation_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: tokens.accessToken, client_id: this.opts.clientId, client_secret: this.opts.clientSecret }),
      signal: AbortSignal.timeout(5_000),
    });
    return res.ok ? 'revoked' : `revocation failed (HTTP ${res.status})`;
  }

  logoutUrl(returnTo: string): string | null {
    return this.opts.logoutUrlBuilder ? this.opts.logoutUrlBuilder(returnTo) : null;
  }
}
