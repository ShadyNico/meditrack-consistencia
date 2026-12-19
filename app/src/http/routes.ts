import { Router } from 'express';
import type { CareOperations } from '../contracts/care';
import type { Queryable } from '../contracts/database';
import type { EventSubscriptions } from '../contracts/events';
import type { AuditReader, UserDirectory } from '../contracts/repositories';
import { NotFoundError, ValidationError } from '../domain/errors';
import { APP_ROLES, isAppRole } from '../auth/permissions';
import type { PgFederatedUserRepository } from '../repositories/PgFederatedUserRepository';
import type { ActivityLogObserver } from '../events/observers/ActivityLogObserver';
import type { CircuitStateProvider } from '../integration/CircuitBreaker';
import type { ExternalMode, FarmaRedAdminClient } from '../integration/farmared/FarmaRedAdminClient';
import type { SimulatedEmailChannel } from '../notifications/channels';
import type { AppointmentService } from '../services/AppointmentService';
import type { CatalogService } from '../services/CatalogService';
import type { ConsistencyChecker } from '../services/ConsistencyChecker';
import type { DemoScenarioService } from '../services/DemoScenarioService';
import type { PatientService } from '../services/PatientService';
import type { PharmacyDispatchService } from '../services/PharmacyDispatchService';
import { CareCommandValidator, parseId } from '../services/validation';

// Controllers only translate HTTP ⇄ services (single responsibility).

export function patientRoutes(service: PatientService): Router {
  const r = Router();
  r.get('/', async (req, res) => {
    res.json(await service.list(req.query.includeInactive === 'true'));
  });
  r.get('/:id', async (req, res) => {
    res.json(await service.get(parseId(req.params.id)));
  });
  r.post('/', async (req, res) => {
    res.status(201).json(await service.create(req.body ?? {}));
  });
  r.put('/:id', async (req, res) => {
    res.json(await service.update(parseId(req.params.id), req.body ?? {}));
  });
  r.delete('/:id', async (req, res) => {
    res.json(await service.deactivate(parseId(req.params.id)));
  });
  r.patch('/:id/reactivate', async (req, res) => {
    res.json(await service.reactivate(parseId(req.params.id)));
  });
  return r;
}

export function appointmentRoutes(service: AppointmentService): Router {
  const r = Router();
  r.get('/', async (req, res) => {
    res.json(await service.list(typeof req.query.status === 'string' ? req.query.status : undefined));
  });
  r.post('/', async (req, res) => {
    res.status(201).json(await service.create(req.body ?? {}));
  });
  r.patch('/:id/cancel', async (req, res) => {
    await service.cancel(parseId(req.params.id));
    res.json({ ok: true });
  });
  return r;
}

export function catalogRoutes(catalog: CatalogService, users: UserDirectory): Router {
  const r = Router();
  r.get('/doctors', async (_req, res) => {
    res.json(await catalog.listDoctors());
  });
  r.get('/medicines', async (_req, res) => {
    res.json(await catalog.listMedicines());
  });
  r.put('/medicines/:id/stock', async (req, res) => {
    res.json(await catalog.setStock(parseId(req.params.id), Number(req.body?.stock)));
  });
  r.get('/prescriptions', async (_req, res) => {
    res.json(await catalog.listPrescriptions());
  });
  r.get('/prescriptions/:id', async (req, res) => {
    res.json(await catalog.getPrescription(parseId(req.params.id)));
  });
  r.get('/users', async (_req, res) => {
    res.json(await users.findAll());
  });
  return r;
}

/**
 * CLIENT of the Proxy pattern: it receives a CareOperations (the composition root
 * injects the Proxy) and does not know whether it is the Proxy or the real service.
 */
export function careRoutes(care: CareOperations, validator: CareCommandValidator): Router {
  const r = Router();
  r.post('/', async (req, res) => {
    const cmd = validator.parse(req.body ?? {});
    // The identity comes from the verified bearer token (req.principal), never from a client-controlled header.
    const p = req.principal!;
    const result = await care.registerCare(cmd, { username: p.username, channel: `api:${p.tokenSource}`, principal: p });
    res.status(201).json(result);
  });
  return r;
}

export function demoRoutes(demo: DemoScenarioService, checker: ConsistencyChecker): Router {
  const r = Router();
  r.post('/normal', async (_req, res) => {
    res.json(await demo.normal());
  });
  r.post('/atomicity', async (_req, res) => {
    res.json(await demo.atomicity());
  });
  r.post('/consistency', async (_req, res) => {
    res.json(await demo.consistency());
  });
  r.post('/isolation', async (req, res) => {
    const scenario = req.body?.scenario === 'last-unit' ? 'last-unit' : 'same-appointment';
    const holdMs = Math.min(Math.max(Number(req.body?.holdMs ?? 2000) || 2000, 0), 10000);
    res.json(await demo.isolation(scenario, holdMs));
  });
  r.get('/invariants', async (_req, res) => {
    res.json(await checker.check());
  });
  return r;
}

export function integrationRoutes(
  dispatcher: PharmacyDispatchService,
  circuit: CircuitStateProvider,
  admin: FarmaRedAdminClient,
): Router {
  const r = Router();
  r.get('/circuit', (_req, res) => {
    res.json(circuit.snapshot());
  });
  r.post('/test-call', async (_req, res) => {
    try {
      const receipt = await dispatcher.sendTestOrder();
      res.json({ ok: true, receipt, circuit: circuit.snapshot() });
    } catch (err) {
      res.status(200).json({ ok: false, error: (err as Error).message, circuit: circuit.snapshot() });
    }
  });
  r.post('/retry-pending', async (_req, res) => {
    res.json({ results: await dispatcher.dispatchPending(), circuit: circuit.snapshot() });
  });
  r.get('/external/mode', async (_req, res) => {
    res.json(await admin.getStatus());
  });
  r.post('/external/mode', async (req, res) => {
    const mode = req.body?.mode as ExternalMode;
    if (!['up', 'down', 'slow'].includes(mode)) throw new ValidationError('mode must be up, down or slow');
    res.json(await admin.setMode(mode));
  });
  return r;
}

/** Public liveness endpoint (used by the durability demo); it exposes no personal data. */
export function healthRoutes(deps: { db: Queryable; bootedAt: Date }): Router {
  const r = Router();
  r.get('/health', async (_req, res) => {
    const { rows } = await deps.db.query(
      `SELECT now() AS "dbNow", pg_postmaster_start_time() AS "dbStartedAt", current_database() AS database, version() AS version`,
    );
    res.json({ status: 'ok', appStartedAt: deps.bootedAt.toISOString(), ...rows[0] });
  });
  return r;
}

/** GET /api/profile: any authenticated caller (no specific permission) sees who the API thinks they are. */
export function profileRoutes(): Router {
  const r = Router();
  r.get('/', (req, res) => {
    const p = req.principal!;
    res.json({
      sub: p.sub,
      username: p.username,
      name: p.name,
      email: p.email,
      role: p.role,
      permissions: p.permissions,
      tokenSource: p.tokenSource,
      provider: p.provider,
      token: { iss: p.claims.iss, aud: p.claims.aud, iat: p.claims.iat, exp: p.claims.exp, jti: p.claims.jti ?? null },
    });
  });
  return r;
}

/** /api/admin/users: role management of federated users (requires manage:users, i.e. ADMIN). */
export function adminRoutes(federated: PgFederatedUserRepository): Router {
  const r = Router();
  r.get('/users', async (_req, res) => {
    res.json(await federated.findAll());
  });
  r.patch('/users/:userKey/role', async (req, res) => {
    const role = req.body?.role;
    if (!isAppRole(role)) throw new ValidationError(`role must be one of ${APP_ROLES.join(', ')}`);
    const updated = await federated.setRole(String(req.params.userKey), role);
    if (!updated) throw new NotFoundError('Federated user not found');
    // Tokens already issued keep the old role until they expire (short TTL); the next /auth/token uses the new one after re-login.
    res.json(updated);
  });
  return r;
}

export function monitoringRoutes(deps: {
  audit: AuditReader;
  email: SimulatedEmailChannel;
  activity: ActivityLogObserver;
  subscriptions: EventSubscriptions;
}): Router {
  const r = Router();
  r.get('/audit', async (req, res) => {
    res.json(await deps.audit.latest(Math.min(Number(req.query.limit ?? 50) || 50, 200)));
  });
  r.get('/notifications', (_req, res) => {
    res.json(deps.email.messages());
  });
  r.get('/activity', async (_req, res) => {
    res.json(await deps.activity.tail(30));
  });
  r.get('/observers', (_req, res) => {
    res.json(deps.subscriptions.observers());
  });
  return r;
}
