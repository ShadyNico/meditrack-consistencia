import type { Queryable } from '../contracts/database';

/** Deny-list of login sessions closed by a logout (see revoked_login_sessions). */
export class PgRevokedSessionRepository {
  constructor(private readonly db: Queryable) {}

  async revoke(sid: string, userKey: string, expiresAt: Date): Promise<void> {
    await this.db.query(
      `INSERT INTO revoked_login_sessions (sid, user_key, expires_at) VALUES ($1, $2, $3) ON CONFLICT (sid) DO NOTHING`,
      [sid, userKey, expiresAt],
    );
  }

  async isRevoked(sid: string): Promise<boolean> {
    const { rowCount } = await this.db.query('SELECT 1 FROM revoked_login_sessions WHERE sid = $1', [sid]);
    return (rowCount ?? 0) > 0;
  }
}
