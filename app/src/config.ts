// Configuración leída de variables de entorno.
// La conexión a PostgreSQL usa las variables estándar de libpq que
// el driver "pg" lee automáticamente: PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE.

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  const value = raw === undefined || raw === '' ? fallback : Number(raw);
  if (!Number.isFinite(value)) throw new Error(`Variable de entorno ${name} inválida: ${raw}`);
  return value;
}

export const config = {
  port: num('PORT', 3000),
  pharmacy: {
    provider: (process.env.PHARMACY_PROVIDER ?? 'farmared') as 'farmared' | 'local',
    baseUrl: process.env.EXTERNAL_SERVICE_URL ?? 'http://localhost:4000',
    timeoutMs: num('EXTERNAL_TIMEOUT_MS', 2000),
  },
  circuitBreaker: {
    failureThreshold: num('CB_FAILURE_THRESHOLD', 3),
    openTimeoutMs: num('CB_OPEN_TIMEOUT_MS', 15000),
  },
  activityLogPath: process.env.ACTIVITY_LOG_PATH ?? 'logs/activity.log',
};
