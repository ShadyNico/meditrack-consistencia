import type pg from 'pg';
import type { TraceStep, TransactionRunner, TxContext } from '../../contracts/database';

let sequence = 0;

/**
 * Ejecuta un bloque de trabajo dentro de una transacción REAL de PostgreSQL
 * usando una conexión dedicada del pool:
 *
 *   BEGIN ISOLATION LEVEL READ COMMITTED
 *     ... trabajo ...
 *   COMMIT            (si todo salió bien)
 *   ROLLBACK          (si cualquier paso lanzó un error)
 *
 * Cada paso queda registrado en una traza que se devuelve al cliente
 * y se imprime en consola, como evidencia de COMMIT / ROLLBACK.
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
      log(`BEGIN "${label}" (aislamiento ${this.isolationLevel}, xid ${rows[0].xid}, conexión pid ${rows[0].pid})`);

      const result = await work({ db: client, id, log });

      await client.query('COMMIT');
      log('COMMIT ✔ todos los cambios fueron confirmados de forma permanente');
      return { result, trace };
    } catch (err) {
      try {
        await client.query('ROLLBACK');
        log(`ROLLBACK ✖ se revirtieron TODOS los cambios de la transacción. Causa: ${(err as Error).message}`);
      } catch (rollbackErr) {
        log(`ROLLBACK falló: ${(rollbackErr as Error).message}`);
      }
      // Se adjunta la traza al error para mostrarla como evidencia.
      if (err && typeof err === 'object') (err as { trace?: TraceStep[] }).trace = trace;
      throw err;
    } finally {
      client.release();
    }
  }
}
