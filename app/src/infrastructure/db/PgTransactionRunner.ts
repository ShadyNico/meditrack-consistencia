import type pg from 'pg';
import type { TraceStep, TransactionRunner, TxContext } from '../../contracts/database';

let sequence = 0;

/**
 * Runs a block of work inside a REAL PostgreSQL transaction
 * using a dedicated connection from the pool:
 *
 *   BEGIN ISOLATION LEVEL READ COMMITTED
 *     ... work ...
 *   COMMIT            (if everything succeeded)
 *   ROLLBACK          (if any step threw an error)
 *
 * Every step is recorded in a trace that is returned to the client
 * and printed to the console, as evidence of COMMIT / ROLLBACK.
 */
export class PgTransactionRunner implements TransactionRunner {
  constructor(
    private readonly pool: pg.Pool,
    private readonly isolationLevel: 'READ COMMITTED' | 'REPEATABLE READ' | 'SERIALIZABLE' = 'READ COMMITTED',
  ) {}

  async run<T>(label: string, work: (tx: TxContext) => Promise<T>): Promise<{ result: T; trace: TraceStep[] }> {
    const id = `TX-${++sequence}`;
    const trace: TraceStep[] = [];
    const log = (step: string) => {
      trace.push({ at: new Date().toISOString(), tx: id, step });
      console.log(`[${id}] ${step}`);
    };

    const client = await this.pool.connect();
    try {
      await client.query(`BEGIN ISOLATION LEVEL ${this.isolationLevel}`);
      const { rows } = await client.query<{ xid: string; pid: number }>(
        'SELECT txid_current()::text AS xid, pg_backend_pid() AS pid',
      );
      log(`BEGIN "${label}" (isolation ${this.isolationLevel}, xid ${rows[0].xid}, connection pid ${rows[0].pid})`);

      const result = await work({ db: client, id, log });

      await client.query('COMMIT');
      log('COMMIT ✔ all changes were permanently committed');
      return { result, trace };
    } catch (err) {
      try {
        await client.query('ROLLBACK');
        log(`ROLLBACK ✖ ALL changes of the transaction were reverted. Cause: ${(err as Error).message}`);
      } catch (rollbackErr) {
        log(`ROLLBACK failed: ${(rollbackErr as Error).message}`);
      }
      // The trace is attached to the error so it can be shown as evidence.
      if (err && typeof err === 'object') (err as { trace?: TraceStep[] }).trace = trace;
      throw err;
    } finally {
      client.release();
    }
  }
}
