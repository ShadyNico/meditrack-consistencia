import type { Queryable } from '../contracts/database';
import type { AuditEntry, AuditReader, AuditWriter } from '../contracts/repositories';

/**
 * Audit entries use their own connection (autocommit), OUTSIDE the business
 * transaction: a failed attempt is therefore recorded even if the
 * business transaction rolls back.
 */
export class PgAuditRepository implements AuditWriter, AuditReader {
  constructor(private readonly db: Queryable) {}

  async record(e: AuditEntry): Promise<void> {
    await this.db.query(
      `INSERT INTO audit_log (event_type, username, entity, entity_id, outcome, detail)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [e.eventType, e.username, e.entity, e.entityId, e.outcome, e.detail ? JSON.stringify(e.detail) : null],
    );
  }

  async latest(limit: number) {
    const { rows } = await this.db.query(
      `SELECT audit_id AS "auditId", event_type AS "eventType", username, entity, entity_id AS "entityId",
              outcome, detail, created_at AS "createdAt"
         FROM audit_log ORDER BY audit_id DESC LIMIT $1`,
      [limit],
    );
    return rows;
  }
}
