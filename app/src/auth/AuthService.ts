import { decodeJwt } from 'jose';
import { tokenFingerprint } from './Auth0TokenVerifier';
import { randomToken } from './providers/oauthUtils';
import type { AuthConfig } from '../config';
import type { UserDirectory } from '../contracts/repositories';
import type { PgFederatedUserRepository } from '../repositories/PgFederatedUserRepository';
import type { PgRevokedSessionRepository } from '../repositories/PgRevokedSessionRepository';
import type { AppRole } from './permissions';
import type { ExternalProfile, SessionUser } from './types';

/**
 * Application-side identity logic, independent of HTTP:
 *  - maps a verified external identity to a MediTrack user and role (just-in-time provisioning);
 *  - logs in the seeded demo users (development only);
 *  - revokes the login session on logout.
 */
export class AuthService {
  constructor(
    private readonly cfg: AuthConfig,
    private readonly federated: PgFederatedUserRepository,
    private readonly demoUsers: UserDirectory,
    private readonly revoked: PgRevokedSessionRepository,
  ) {}

  /** Bootstrap role for a first login; only trusted when the provider says the e-mail is verified. */
  private initialRole(profile: ExternalProfile): AppRole {
    const email = profile.email?.toLowerCase();
    if (!email || profile.emailVerified === false) return 'GUEST';
    if (this.cfg.bootstrapRoles.admin.includes(email)) return 'ADMIN';
    if (this.cfg.bootstrapRoles.doctor.includes(email)) return 'DOCTOR';
    if (this.cfg.bootstrapRoles.receptionist.includes(email)) return 'RECEPCIONISTA';
    return 'GUEST'; // least privilege: an ADMIN must grant more
  }

  async loginFederated(profile: ExternalProfile): Promise<SessionUser> {
    const userKey = `${profile.provider}|${profile.subject}`;
    const stored = await this.federated.upsertOnLogin(userKey, profile, this.initialRole(profile));
    if (!stored.isActive) throw new Error('This account has been disabled in MediTrack');
    const handle = profile.email ?? (profile.login ? `${profile.provider}:${profile.login}` : userKey);
    return {
      userKey,
      provider: profile.provider,
      username: handle.slice(0, 50), // audit_log.username and prescriptions.created_by are VARCHAR(50)
      name: profile.name,
      email: profile.email,
      picture: profile.picture,
      role: stored.role,
      loginSessionId: randomToken(24),
      authenticatedAt: new Date().toISOString(),
    };
  }

  async loginDemo(username: string): Promise<SessionUser | null> {
    if (!this.cfg.allowDemoLogin) return null;
    const user = await this.demoUsers.findByUsername(username);
    if (!user || !user.isActive) return null;
    return {
      userKey: `demo|${user.username}`,
      provider: 'demo',
      username: user.username,
      name: user.fullName,
      email: null,
      picture: null,
      role: user.role,
      loginSessionId: randomToken(24),
      authenticatedAt: new Date().toISOString(),
    };
  }

  /** Every local JWT of this login carries its sid; after this call they are all rejected. */
  async revokeLoginSession(user: SessionUser): Promise<void> {
    const maxTokenLife = new Date(Date.now() + (this.cfg.jwt.ttlSeconds + this.cfg.jwt.clockToleranceSeconds + 60) * 1000);
    await this.revoked.revoke(user.loginSessionId, user.userKey, maxTokenLife);
  }

  /**
   * Auth0 cannot recall a JWT access token before "exp", so MediTrack (the resource server)
   * remembers its fingerprint and rejects it until it expires.
   */
  async revokeAuth0Token(user: SessionUser, accessToken: string): Promise<void> {
    const { exp } = decodeJwt(accessToken); // the token came from Auth0's token endpoint, only "exp" is read
    const expiresAt = new Date(((exp ?? Date.now() / 1000 + 86_400) + this.cfg.jwt.clockToleranceSeconds) * 1000);
    await this.revoked.revoke(tokenFingerprint(accessToken), user.userKey, expiresAt);
  }
}
