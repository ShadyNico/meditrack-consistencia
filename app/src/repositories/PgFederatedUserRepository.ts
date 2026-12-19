import type { Queryable } from '../contracts/database';
import type { AppRole } from '../auth/permissions';
import type { ExternalProfile } from '../auth/types';

export interface FederatedUser {
  userKey: string;
  provider: string;
  subject: string;
  email: string | null;
  fullName: string;
  pictureUrl: string | null;
  role: AppRole;
  isActive: boolean;
  loginCount: number;
  firstLoginAt: string;
  lastLoginAt: string;
}

const COLUMNS = `user_key AS "userKey", provider, subject, email, full_name AS "fullName", picture_url AS "pictureUrl",
  role, is_active AS "isActive", login_count AS "loginCount", first_login_at AS "firstLoginAt", last_login_at AS "lastLoginAt"`;

/** Users that signed in through Google, GitHub or Auth0, with the role MediTrack assigns to them. */
export class PgFederatedUserRepository {
  constructor(private readonly db: Queryable) {}

  /**
   * Creates the user on the first login (with the bootstrap role) or refreshes the profile data.
   * The role of an existing user is never overwritten here: only an ADMIN can change it.
   */
  async upsertOnLogin(userKey: string, profile: ExternalProfile, initialRole: AppRole): Promise<FederatedUser> {
    const { rows } = await this.db.query<FederatedUser>(
      `INSERT INTO federated_users (user_key, provider, subject, email, full_name, picture_url, role, login_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 1)
       ON CONFLICT (user_key) DO UPDATE
         SET email = EXCLUDED.email, full_name = EXCLUDED.full_name, picture_url = EXCLUDED.picture_url,
             login_count = federated_users.login_count + 1, last_login_at = now()
       RETURNING ${COLUMNS}`,
      [userKey, profile.provider, profile.subject, profile.email, profile.name.slice(0, 150), profile.picture, initialRole],
    );
    return rows[0];
  }

  async findAll(): Promise<FederatedUser[]> {
    const { rows } = await this.db.query<FederatedUser>(`SELECT ${COLUMNS} FROM federated_users ORDER BY last_login_at DESC`);
    return rows;
  }

  async setRole(userKey: string, role: AppRole): Promise<FederatedUser | null> {
    const { rows } = await this.db.query<FederatedUser>(
      `UPDATE federated_users SET role = $2 WHERE user_key = $1 RETURNING ${COLUMNS}`,
      [userKey, role],
    );
    return rows[0] ?? null;
  }
}
