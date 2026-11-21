import type { Queryable } from '../contracts/database';
import type { UserDirectory } from '../contracts/repositories';
import type { UserIdentity } from '../domain/types';

const COLUMNS = `username, full_name AS "fullName", role, doctor_id AS "doctorId", is_active AS "isActive"`;

export class PgUserDirectory implements UserDirectory {
  constructor(private readonly db: Queryable) {}

  async findByUsername(username: string): Promise<UserIdentity | null> {
    const { rows } = await this.db.query<UserIdentity>(`SELECT ${COLUMNS} FROM app_users WHERE username = $1`, [
      username,
    ]);
    return rows[0] ?? null;
  }

  async findAll(): Promise<UserIdentity[]> {
    const { rows } = await this.db.query<UserIdentity>(`SELECT ${COLUMNS} FROM app_users ORDER BY username`);
    return rows;
  }
}
