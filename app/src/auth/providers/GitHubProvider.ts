import type { ExternalProfile, ProviderTokens } from '../types';
import type { IdentityProvider } from './IdentityProvider';
import { OAuthFlowError, pkceChallenge, postForm, type PendingAuthorization } from './oauthUtils';

const AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const API = 'https://api.github.com';

/**
 * GitHub OAuth App (plain OAuth 2.0, Authorization Code flow).
 * GitHub does NOT implement OpenID Connect for OAuth Apps: there is no ID token,
 * so the identity is obtained by calling the GitHub REST API with the access token.
 */
export class GitHubProvider implements IdentityProvider {
  readonly name = 'github' as const;
  readonly displayName = 'GitHub';
  readonly protocol = 'oauth2' as const;

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly redirectUri: string,
  ) {}

  async authorizationUrl(pending: PendingAuthorization): Promise<string> {
    const url = new URL(AUTHORIZE_URL);
    url.search = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      scope: 'read:user user:email', // least privilege: read the profile and e-mail only
      state: pending.state,
      code_challenge: pkceChallenge(pending.codeVerifier),
      code_challenge_method: 'S256',
      allow_signup: 'false',
    }).toString();
    return url.toString();
  }

  async handleCallback(code: string, pending: PendingAuthorization) {
    const tokenResponse = await postForm(TOKEN_URL, {
      client_id: this.clientId,
      client_secret: this.clientSecret,
      code,
      redirect_uri: this.redirectUri,
      code_verifier: pending.codeVerifier,
    });
    const accessToken = String(tokenResponse.access_token ?? '');
    if (!accessToken) throw new OAuthFlowError('GitHub did not return an access token');

    const tokens: ProviderTokens = {
      accessToken,
      idToken: null,
      tokenType: (tokenResponse.token_type as string) ?? 'bearer',
      scope: (tokenResponse.scope as string) ?? null,
      expiresIn: typeof tokenResponse.expires_in === 'number' ? tokenResponse.expires_in : null,
    };

    const user = await this.api<Record<string, unknown>>('/user', accessToken);
    let email = (user.email as string | null) ?? null;
    let emailVerified: boolean | null = null;
    // The public profile e-mail is often hidden; /user/emails needs the user:email scope.
    const emails = await this.api<Array<{ email: string; primary: boolean; verified: boolean }>>('/user/emails', accessToken).catch(
      () => [],
    );
    const primary = emails.find((e) => e.primary) ?? emails[0];
    if (primary) {
      email = primary.email;
      emailVerified = primary.verified;
    }

    const profile: ExternalProfile = {
      provider: 'github',
      subject: String(user.id),
      name: String(user.name ?? user.login),
      email,
      emailVerified,
      picture: (user.avatar_url as string) ?? null,
      login: (user.login as string) ?? null,
      raw: {
        user: {
          id: user.id,
          login: user.login,
          name: user.name,
          avatar_url: user.avatar_url,
          html_url: user.html_url,
          company: user.company,
          location: user.location,
          public_repos: user.public_repos,
          created_at: user.created_at,
        },
        emails,
      },
    };
    return { profile, tokens };
  }

  private async api<T>(path: string, accessToken: string): Promise<T> {
    const res = await fetch(`${API}${path}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'MediTrack-OAuth-Client',
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new OAuthFlowError(`GitHub API ${path} answered HTTP ${res.status}`);
    return (await res.json()) as T;
  }

  /** Revokes the OAuth grant token: DELETE /applications/{client_id}/token (Basic auth with the app credentials). */
  async revoke(tokens: ProviderTokens): Promise<string> {
    if (!tokens.accessToken) return 'no token';
    const res = await fetch(`${API}/applications/${this.clientId}/token`, {
      method: 'DELETE',
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64')}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'MediTrack-OAuth-Client',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ access_token: tokens.accessToken }),
      signal: AbortSignal.timeout(5_000),
    });
    return res.status === 204 ? 'revoked' : `revocation failed (HTTP ${res.status})`;
  }
}
