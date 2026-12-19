import { Router, type Request } from 'express';
import { decodeJwt, decodeProtectedHeader } from 'jose';
import type { Auth0TokenVerifier } from '../auth/Auth0TokenVerifier';
import type { AuthService } from '../auth/AuthService';
import { describeJwtError, TokenRejectedError, type LocalTokenService } from '../auth/LocalTokenService';
import type { IdentityProvider } from '../auth/providers/IdentityProvider';
import { maskToken, newPendingAuthorization, OAuthFlowError, type PendingAuthorization } from '../auth/providers/oauthUtils';
import type { ProviderTokens, SessionUser } from '../auth/types';
import type { AuditWriter, UserDirectory } from '../contracts/repositories';

declare module 'express-session' {
  interface SessionData {
    pendingAuth?: PendingAuthorization;
    user?: SessionUser;
    providerTokens?: ProviderTokens;
    profile?: Record<string, unknown>;
  }
}

const PENDING_MAX_AGE_MS = 10 * 60_000;

/** Promisified session helpers (express-session uses callbacks). */
const regenerate = (req: Request) => new Promise<void>((ok, ko) => req.session.regenerate((e) => (e ? ko(e) : ok())));
const save = (req: Request) => new Promise<void>((ok, ko) => req.session.save((e) => (e ? ko(e) : ok())));
const destroy = (req: Request) => new Promise<void>((ok, ko) => req.session.destroy((e) => (e ? ko(e) : ok())));

export interface AuthRouteDeps {
  providers: Map<string, IdentityProvider>;
  authService: AuthService;
  tokens: LocalTokenService;
  auth0Verifier: Auth0TokenVerifier | null;
  demoUsers: UserDirectory;
  allowDemoLogin: boolean;
  baseUrl: string;
  cookieName: string;
  audit: AuditWriter;
}

/**
 * Authentication endpoints (browser-facing, session cookie based):
 *   GET  /auth/providers            configured providers
 *   GET  /auth/:provider/login      starts the Authorization Code flow (redirect to the provider)
 *   GET  /auth/:provider/callback   redirect URI: validates state, exchanges the code, creates the session
 *   POST /auth/demo/login           seeded users without password (only if ALLOW_DEMO_LOGIN=true)
 *   GET  /auth/me                   profile kept in the session + evidence of the provider tokens (masked)
 *   POST /auth/token                exchanges the session for a short-lived MediTrack JWT
 *   GET  /auth/auth0/token          Auth0 access token for the MediTrack API (to test it with Postman)
 *   POST /auth/jwt/inspect          decodes a JWT AND verifies it, step by step (evidence)
 *   POST /auth/logout               revokes tokens, destroys the session, optional provider logout
 */
export function authRoutes(d: AuthRouteDeps): Router {
  const r = Router();

  r.get('/providers', async (_req, res) => {
    res.json({
      providers: [...d.providers.values()].map((p) => ({ name: p.name, displayName: p.displayName, protocol: p.protocol })),
      demoLogin: d.allowDemoLogin,
      demoUsers: d.allowDemoLogin ? await d.demoUsers.findAll() : [],
    });
  });

  // ---------------------------------------------------------------- 1) redirect to the provider
  r.get('/:provider/login', async (req, res) => {
    const provider = d.providers.get(req.params.provider);
    if (!provider) return res.status(404).json({ error: { code: 'PROVIDER_NOT_CONFIGURED', message: `Provider "${req.params.provider}" is not configured` } });
    const pending = newPendingAuthorization(provider.name);
    req.session.pendingAuth = pending;
    await save(req);
    const url = await provider.authorizationUrl(pending);
    console.log(`[AUTH] → redirecting to ${provider.displayName} (${provider.protocol}, state=${pending.state.slice(0, 6)}…)`);
    res.redirect(302, url);
  });

  // ---------------------------------------------------------------- 2) callback (redirect URI)
  r.get('/:provider/callback', async (req, res) => {
    const provider = d.providers.get(req.params.provider);
    const fail = (message: string) => {
      console.log(`[AUTH] ✖ ${req.params.provider} callback: ${message}`);
      res.redirect(302, `/?authError=${encodeURIComponent(message)}`);
    };
    if (!provider) return fail('Unknown provider');

    const pending = req.session.pendingAuth;
    delete req.session.pendingAuth; // single use: a replayed callback finds nothing
    const { code, state, error, error_description: errorDescription } = req.query as Record<string, string | undefined>;

    if (error) return fail(`${provider.displayName} returned "${error}": ${errorDescription ?? 'authorization denied'}`);
    if (!pending || pending.provider !== provider.name) return fail('No login in progress for this browser session (start again)');
    if (Date.now() - pending.createdAt > PENDING_MAX_AGE_MS) return fail('The login attempt expired (start again)');
    if (!state || state !== pending.state) return fail('Invalid "state" parameter (possible CSRF): login rejected');
    if (!code) return fail('Missing authorization code');

    try {
      const { profile, tokens } = await provider.handleCallback(code, pending);
      const user = await d.authService.loginFederated(profile);
      await regenerate(req); // new session id after login: prevents session fixation
      req.session.user = user;
      req.session.providerTokens = tokens;
      req.session.profile = profile.raw;
      await save(req);
      await d.audit.record({
        eventType: 'LOGIN', username: user.username, entity: 'session', entityId: null, outcome: 'OK',
        detail: { provider: provider.name, protocol: provider.protocol, role: user.role, emailVerified: profile.emailVerified },
      });
      console.log(`[AUTH] ✔ ${provider.displayName} login: ${user.username} (${user.role})`);
      res.redirect(302, '/?login=ok');
    } catch (err) {
      fail(err instanceof OAuthFlowError ? err.message : `Login failed: ${(err as Error).message}`);
    }
  });

  // ---------------------------------------------------------------- demo login (development only)
  r.post('/demo/login', async (req, res) => {
    if (!d.allowDemoLogin) return res.status(404).json({ error: { code: 'DEMO_LOGIN_DISABLED', message: 'Demo login is disabled (ALLOW_DEMO_LOGIN=false)' } });
    const user = await d.authService.loginDemo(String(req.body?.username ?? ''));
    if (!user) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Unknown or inactive demo user' } });
    await regenerate(req);
    req.session.user = user;
    await save(req);
    await d.audit.record({ eventType: 'LOGIN', username: user.username, entity: 'session', entityId: null, outcome: 'OK', detail: { provider: 'demo', role: user.role } });
    res.json({ user, ...(await d.tokens.issue(user, Number(req.body?.ttlSeconds) || undefined)) });
  });

  // ---------------------------------------------------------------- session information
  r.get('/me', (req, res) => {
    const user = req.session.user;
    if (!user) return res.status(401).json({ error: { code: 'NO_SESSION', message: 'Not signed in' } });
    const t = req.session.providerTokens;
    res.json({
      user,
      profile: req.session.profile ?? null,
      providerTokens: t
        ? {
            accessToken: maskToken(t.accessToken),
            idToken: t.idToken ? { masked: maskToken(t.idToken), header: decodeProtectedHeader(t.idToken), claims: decodeJwt(t.idToken) } : null,
            tokenType: t.tokenType,
            scope: t.scope,
            expiresIn: t.expiresIn,
          }
        : null,
      session: { cookie: d.cookieName, expiresAt: req.session.cookie.expires },
    });
  });

  /** Session → local JWT. A shorter lifetime can be requested (used to demonstrate expiration). */
  r.post('/token', async (req, res) => {
    const user = req.session.user;
    if (!user) return res.status(401).json({ error: { code: 'NO_SESSION', message: 'Sign in first' } });
    const ttl = Number(req.body?.ttlSeconds);
    res.set('Cache-Control', 'no-store').json(await d.tokens.issue(user, Number.isFinite(ttl) && ttl > 0 ? ttl : undefined));
  });

  /** Access token that Auth0 issued for the MediTrack API (audience = AUTH0_AUDIENCE). */
  r.get('/auth0/token', (req, res) => {
    const user = req.session.user;
    const t = req.session.providerTokens;
    if (!user || user.provider !== 'auth0' || !t?.accessToken) {
      return res.status(404).json({ error: { code: 'NO_AUTH0_TOKEN', message: 'Sign in with Auth0 to obtain an access token for the API' } });
    }
    let claims: unknown = null;
    try {
      claims = decodeJwt(t.accessToken);
    } catch {
      claims = 'opaque token (no audience was requested, so Auth0 did not return a JWT)';
    }
    res.set('Cache-Control', 'no-store').json({ accessToken: t.accessToken, tokenType: t.tokenType, scope: t.scope, expiresIn: t.expiresIn, claims });
  });

  // ---------------------------------------------------------------- JWT inspector (decode ≠ verify)
  r.post('/jwt/inspect', async (req, res) => {
    const token = String(req.body?.token ?? '').trim();
    const parts = token.split('.');
    if (parts.length !== 3) return res.status(400).json({ error: { code: 'INVALID_JWT', message: 'A JWT has three Base64URL parts separated by dots' } });

    let header: Record<string, unknown>, payload: Record<string, unknown>;
    try {
      header = decodeProtectedHeader(token) as Record<string, unknown>;
      payload = decodeJwt(token) as Record<string, unknown>;
    } catch (err) {
      return res.status(400).json({ error: { code: 'INVALID_JWT', message: (err as Error).message } });
    }

    let verification: Record<string, unknown>;
    try {
      const verifier =
        payload.iss === d.tokens.issuer ? d.tokens : d.auth0Verifier && payload.iss === d.auth0Verifier.issuer ? d.auth0Verifier : null;
      if (!verifier) throw new TokenRejectedError('invalid_token', `Untrusted issuer: ${String(payload.iss)}`);
      const principal = await verifier.verify(token);
      verification = { valid: true, verifiedBy: principal.tokenSource === 'local' ? 'LocalTokenService (HS256)' : 'Auth0TokenVerifier (RS256 / JWKS)', permissions: principal.permissions };
    } catch (err) {
      verification = { valid: false, reason: err instanceof TokenRejectedError ? err.message : describeJwtError(err), code: (err as { code?: string }).code ?? null };
    }

    const time = (v: unknown) => (typeof v === 'number' ? new Date(v * 1000).toISOString() : null);
    const now = Math.floor(Date.now() / 1000);
    res.json({
      parts: { header: parts[0], payload: parts[1], signature: parts[2] },
      header,
      payload,
      registeredClaims: {
        sub: { value: payload.sub ?? null, meaning: 'Subject: the user the token is about' },
        iss: { value: payload.iss ?? null, meaning: 'Issuer: who created and signed the token' },
        aud: { value: payload.aud ?? null, meaning: 'Audience: the API that must accept it' },
        iat: { value: payload.iat ?? null, utc: time(payload.iat), meaning: 'Issued at' },
        exp: { value: payload.exp ?? null, utc: time(payload.exp), meaning: 'Expiration time', secondsLeft: typeof payload.exp === 'number' ? payload.exp - now : null },
      },
      signature: { algorithm: header.alg, bytes: Buffer.from(parts[2], 'base64url').length },
      verification,
      note: 'Header and payload are only Base64URL-encoded: anyone can read them. Only the verification proves integrity and authenticity.',
    });
  });

  // ---------------------------------------------------------------- logout
  r.post('/logout', async (req, res) => {
    const user = req.session.user;
    const tokens = req.session.providerTokens;
    const result: Record<string, unknown> = { loggedOut: true };
    if (user) {
      await d.authService.revokeLoginSession(user); // every local JWT of this session becomes invalid
      result.localTokens = 'revoked (sid added to revoked_login_sessions)';
      if (user.provider === 'auth0' && tokens?.accessToken && d.auth0Verifier) {
        await d.authService.revokeAuth0Token(user, tokens.accessToken);
        result.auth0Token = 'rejected by this API from now on (fingerprint added to the deny-list)';
      }
      const provider = d.providers.get(user.provider);
      if (provider?.revoke && tokens) {
        result.providerToken = await provider.revoke(tokens).catch((e) => `revocation error: ${(e as Error).message}`);
      }
      const logoutUrl = provider?.logoutUrl?.(d.baseUrl);
      if (logoutUrl) result.providerLogoutUrl = logoutUrl; // Auth0: also end the session at the IdP
      await d.audit.record({ eventType: 'LOGOUT', username: user.username, entity: 'session', entityId: null, outcome: 'OK', detail: { provider: user.provider, ...result } });
      console.log(`[AUTH] ✔ logout ${user.username}: ${JSON.stringify(result)}`);
    }
    await destroy(req);
    res.clearCookie(d.cookieName, { path: '/' }).json(result);
  });

  return r;
}
