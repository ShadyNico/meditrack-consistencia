import pg from 'pg';

// DATE → 'YYYY-MM-DD' text (avoids time zone shifts)
pg.types.setTypeParser(1082, (v) => v);
// NUMERIC → number
pg.types.setTypeParser(1700, (v) => Number.parseFloat(v));
// BIGINT (count(*)) → number
pg.types.setTypeParser(20, (v) => Number.parseInt(v, 10));

export function createPool(): pg.Pool {
  const pool = new pg.Pool({ max: 15, application_name: 'meditrack-app' });
  pool.on('error', (err) => console.error('[DB] error in idle pool client:', err.message));
  return pool;
}

export async function waitForDatabase(pool: pg.Pool, attempts = 30, delayMs = 2000): Promise<void> {
  for (let i = 1; i <= attempts; i++) {
    try {
      await pool.query('SELECT 1');
      console.log('[DB] Connected to PostgreSQL');
      return;
    } catch (err) {
      console.log(`[DB] PostgreSQL not available yet (attempt ${i}/${attempts}): ${(err as Error).message}`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw new Error('Could not connect to PostgreSQL');
}
