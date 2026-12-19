import connectPgSimple from 'connect-pg-simple';
import express from 'express';
import session from 'express-session';
import path from 'node:path';
import { buildAuth } from './auth/authContainer';
import { PERMISSIONS as P } from './auth/permissions';
import { config } from './config';
import { buildContainer } from './container';
import { authenticate, requireByMethod, requirePermission } from './http/authMiddleware';
import { authRoutes } from './http/authRoutes';
import { errorHandler } from './http/errorHandler';
import {
  adminRoutes,
  appointmentRoutes,
  careRoutes,
  catalogRoutes,
  demoRoutes,
  healthRoutes,
  integrationRoutes,
  monitoringRoutes,
  patientRoutes,
  profileRoutes,
} from './http/routes';
import { ensureAuthSchema } from './infrastructure/db/authSchema';
import { createPool, waitForDatabase } from './infrastructure/db/pool';

async function main(): Promise<void> {
  const bootedAt = new Date();
  const pool = createPool();
  await waitForDatabase(pool);
  await ensureAuthSchema(pool);

  const c = buildContainer(pool);
  const auth = buildAuth(config.auth, pool, c.users);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  // Basic security headers for the web UI (Google/GitHub avatars are loaded as images).
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data: https://*.googleusercontent.com https://avatars.githubusercontent.com https://s.gravatar.com https://*.auth0.com https://cdn.auth0.com https://*.wp.com; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'",
    });
    next();
  });
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // ------------------------------------------------------------------ session (browser ↔ /auth/*)
  // Server-side sessions stored in PostgreSQL: the browser only holds an opaque, HttpOnly cookie.
  const PgSessionStore = connectPgSimple(session);
  app.use(
    '/auth',
    session({
      name: config.auth.session.cookieName,
      secret: config.auth.session.secret,
      store: new PgSessionStore({ pool, tableName: 'user_sessions', createTableIfMissing: true }),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true, // not readable from JavaScript (XSS cannot steal it)
        sameSite: 'lax', // sent on the top-level OAuth redirects, not on cross-site POSTs (CSRF)
        secure: config.auth.session.secureCookie,
        maxAge: config.auth.session.maxAgeMs,
        path: '/auth',
      },
    }),
  );
  app.use(
    '/auth',
    authRoutes({
      providers: auth.providers,
      authService: auth.authService,
      tokens: auth.tokens,
      auth0Verifier: auth.auth0Verifier,
      demoUsers: c.users,
      allowDemoLogin: config.auth.allowDemoLogin,
      baseUrl: config.auth.baseUrl,
      cookieName: config.auth.session.cookieName,
      audit: c.audit,
    }),
  );

  // ------------------------------------------------------------------ REST API (bearer tokens)
  app.use('/api', healthRoutes({ db: pool, bootedAt })); // public

  // From here on, every /api route requires a verified JWT (local or Auth0) …
  app.use('/api', authenticate(auth.tokens, auth.auth0Verifier));

  // … and a permission checked on the backend (401 = who are you?, 403 = you may not).
  const guard = (perm: (typeof P)[keyof typeof P]) => requirePermission(perm, c.audit);
  app.use('/api/profile', profileRoutes());
  app.use('/api/patients', requireByMethod(P.READ_RECORDS, P.WRITE_RECORDS, c.audit), patientRoutes(c.patientService));
  app.use('/api/appointments', requireByMethod(P.READ_RECORDS, P.WRITE_RECORDS, c.audit), appointmentRoutes(c.appointmentService));
  app.use(['/api/doctors', '/api/medicines', '/api/prescriptions', '/api/users'], requireByMethod(P.READ_RECORDS, P.RUN_DEMOS, c.audit));
  app.use('/api', catalogRoutes(c.catalogService, c.users));
  app.use('/api/care', guard(P.WRITE_CARE), careRoutes(c.care, c.careValidator));
  app.use('/api/demo', guard(P.RUN_DEMOS), demoRoutes(c.demo, c.checker));
  app.use('/api/integration', guard(P.RUN_DEMOS), integrationRoutes(c.dispatcher, c.breaker, c.externalAdmin));
  app.use('/api/admin', guard(P.MANAGE_USERS), adminRoutes(auth.federated));
  app.use(['/api/audit', '/api/notifications', '/api/activity', '/api/observers'], guard(P.READ_AUDIT));
  app.use('/api', monitoringRoutes({ audit: c.audit, email: c.email, activity: c.activity, subscriptions: c.bus }));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });
  app.use(errorHandler);

  const server = app.listen(config.port, () => {
    console.log(`[APP] MediTrack listening on http://localhost:${config.port} (started ${bootedAt.toISOString()})`);
    console.log(`[APP] Pharmacy provider: ${c.providerName} | Circuit Breaker: threshold ${config.circuitBreaker.failureThreshold} failures, wait ${config.circuitBreaker.openTimeoutMs} ms`);
    console.log(
      `[AUTH] Identity providers: ${[...auth.providers.keys()].join(', ') || '(none configured)'} | Auth0 API tokens: ${auth.auth0Verifier ? `accepted (aud=${config.auth.auth0.audience})` : 'disabled'} | demo login: ${config.auth.allowDemoLogin ? 'ENABLED (development only)' : 'disabled'} | local JWT: HS256, iss=${config.auth.jwt.issuer}, aud=${config.auth.jwt.audience}, ttl=${config.auth.jwt.ttlSeconds}s`,
    );
  });

  const shutdown = (signal: string) => {
    console.log(`[APP] ${signal} received: closing server and connections…`);
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[APP] Fatal startup error:', err);
  process.exit(1);
});
