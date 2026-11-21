import express from 'express';
import path from 'node:path';
import { config } from './config';
import { buildContainer } from './container';
import { errorHandler } from './http/errorHandler';
import {
  appointmentRoutes,
  careRoutes,
  catalogRoutes,
  demoRoutes,
  integrationRoutes,
  monitoringRoutes,
  patientRoutes,
} from './http/routes';
import { createPool, waitForDatabase } from './infrastructure/db/pool';

async function main(): Promise<void> {
  const bootedAt = new Date();
  const pool = createPool();
  await waitForDatabase(pool);

  const c = buildContainer(pool);
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.use('/api/patients', patientRoutes(c.patientService));
  app.use('/api/appointments', appointmentRoutes(c.appointmentService));
  app.use('/api', catalogRoutes(c.catalogService, c.users));
  app.use('/api/care', careRoutes(c.care, c.careValidator));
  app.use('/api/demo', demoRoutes(c.demo, c.checker));
  app.use('/api/integration', integrationRoutes(c.dispatcher, c.breaker, c.externalAdmin));
  app.use(
    '/api',
    monitoringRoutes({ db: pool, bootedAt, audit: c.audit, email: c.email, activity: c.activity, subscriptions: c.bus }),
  );
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ruta no encontrada' } });
  });
  app.use(errorHandler);

  const server = app.listen(config.port, () => {
    console.log(`[APP] MediTrack escuchando en http://localhost:${config.port} (iniciada ${bootedAt.toISOString()})`);
    console.log(`[APP] Proveedor de farmacia: ${c.providerName} | Circuit Breaker: umbral ${config.circuitBreaker.failureThreshold} fallos, espera ${config.circuitBreaker.openTimeoutMs} ms`);
  });

  const shutdown = (signal: string) => {
    console.log(`[APP] ${signal} recibido: cerrando servidor y conexiones…`);
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[APP] Error fatal al iniciar:', err);
  process.exit(1);
});
