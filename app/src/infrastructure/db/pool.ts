import pg from 'pg';

// DATE → texto 'YYYY-MM-DD' (evita desplazamientos por zona horaria)
pg.types.setTypeParser(1082, (v) => v);
// NUMERIC → number
pg.types.setTypeParser(1700, (v) => Number.parseFloat(v));
// BIGINT (count(*)) → number
pg.types.setTypeParser(20, (v) => Number.parseInt(v, 10));

export function createPool(): pg.Pool {
  const pool = new pg.Pool({ max: 15, application_name: 'meditrack-app' });
  pool.on('error', (err) => console.error('[DB] error en cliente inactivo del pool:', err.message));
  return pool;
}

export async function waitForDatabase(pool: pg.Pool, attempts = 30, delayMs = 2000): Promise<void> {
  for (let i = 1; i <= attempts; i++) {
    try {
      await pool.query('SELECT 1');
      console.log('[DB] Conexión con PostgreSQL establecida');
      return;
    } catch (err) {
      console.log(`[DB] PostgreSQL aún no disponible (intento ${i}/${attempts}): ${(err as Error).message}`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw new Error('No fue posible conectar con PostgreSQL');
}
