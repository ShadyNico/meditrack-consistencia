import type { CareCommand, CareOperations, CareResult, RequestContext } from '../contracts/care';
import type { AuditWriter, UserDirectory } from '../contracts/repositories';
import { AccessDeniedError, AppError, UnauthenticatedError } from '../domain/errors';
import type { Role } from '../domain/types';
import { PERMISSIONS } from '../auth/permissions';

/**
 * PROXY PATTERN (protection proxy + audit).
 *
 *   Client (careRoutes) → ClinicalCareServiceProxy → ClinicalCareService (real service)
 *
 * Implements the SAME interface as the real service (CareOperations), so the
 * client does not notice the difference. Before delegating it:
 *   - identifies the caller: from the verified JWT (ctx.principal) for API requests, or by
 *     username lookup for the internal demo scenarios;
 *   - checks the caller's permission (write:care, held by DOCTOR and ADMIN);
 *   - records who, when and with which result (audit_log table);
 *   - measures the duration of the operation.
 */
export class ClinicalCareServiceProxy implements CareOperations {
  constructor(
    private readonly realService: CareOperations,
    private readonly users: UserDirectory,
    private readonly audit: AuditWriter,
    private readonly allowedRoles: Role[] = ['DOCTOR', 'ADMIN'],
  ) {}

  async registerCare(cmd: CareCommand, ctx: RequestContext): Promise<CareResult> {
    const startedAt = new Date();
    const who = ctx.username ?? '(anonymous)';
    console.log(`[PROXY] ${startedAt.toISOString()} user=${who} channel=${ctx.channel} → care of appointment #${cmd.appointmentId}`);

    // Token-based identity: the API middleware already verified the JWT (signature, iss, aud, exp)
    // and the route required "write:care"; the Proxy checks the permission again (defense in depth).
    if (ctx.principal) return this.registerForPrincipal(cmd, ctx, startedAt);

    const user = ctx.username ? await this.users.findByUsername(ctx.username) : null;
    if (!user || !user.isActive) {
      await this.audit.record({
        eventType: 'ACCESO_DENEGADO', username: ctx.username, entity: 'appointment', entityId: cmd.appointmentId,
        outcome: 'DENEGADO', detail: { reason: 'Unknown or inactive user', channel: ctx.channel },
      });
      console.log(`[PROXY] ✖ access denied: user "${who}" not recognized`);
      throw new UnauthenticatedError();
    }
    if (!this.allowedRoles.includes(user.role)) {
      await this.audit.record({
        eventType: 'ACCESO_DENEGADO', username: user.username, entity: 'appointment', entityId: cmd.appointmentId,
        outcome: 'DENEGADO', detail: { reason: `Role ${user.role} has no permission`, channel: ctx.channel },
      });
      console.log(`[PROXY] ✖ access denied: role ${user.role} cannot register care`);
      throw new AccessDeniedError(`Role ${user.role} cannot register medical care. Allowed roles: ${this.allowedRoles.join(', ')}`);
    }

    await this.audit.record({
      eventType: 'ATENCION_SOLICITADA', username: user.username, entity: 'appointment', entityId: cmd.appointmentId,
      outcome: 'AUTORIZADO',
      detail: { role: user.role, items: cmd.items.length, simulateFailure: !!cmd.simulateFailure, holdMs: cmd.holdMs ?? 0 },
    });
    console.log(`[PROXY] ✔ ${user.username} (${user.role}) authorized; delegating to the real service`);
    return this.delegate(cmd, ctx, startedAt, user.username, user.role);
  }

  /** Authorization for callers identified by a verified access token (local JWT or Auth0). */
  private async registerForPrincipal(cmd: CareCommand, ctx: RequestContext, startedAt: Date): Promise<CareResult> {
    const p = ctx.principal!;
    const roleLabel = p.role ?? `${p.tokenSource} token`;
    if (!p.permissions.includes(PERMISSIONS.WRITE_CARE)) {
      await this.audit.record({
        eventType: 'ACCESO_DENEGADO', username: p.username, entity: 'appointment', entityId: cmd.appointmentId,
        outcome: 'DENEGADO', detail: { reason: `Missing ${PERMISSIONS.WRITE_CARE}`, tokenSource: p.tokenSource, channel: ctx.channel },
      });
      throw new AccessDeniedError(`The token of ${p.username} does not grant "${PERMISSIONS.WRITE_CARE}"`);
    }
    await this.audit.record({
      eventType: 'ATENCION_SOLICITADA', username: p.username, entity: 'appointment', entityId: cmd.appointmentId,
      outcome: 'AUTORIZADO',
      detail: { role: roleLabel, sub: p.sub, tokenSource: p.tokenSource, items: cmd.items.length, simulateFailure: !!cmd.simulateFailure, holdMs: cmd.holdMs ?? 0 },
    });
    console.log(`[PROXY] ✔ ${p.username} (${roleLabel}) authorized by ${p.tokenSource} JWT; delegating to the real service`);
    return this.delegate(cmd, ctx, startedAt, p.username, roleLabel, p.tokenSource);
  }

  private async delegate(
    cmd: CareCommand, ctx: RequestContext, startedAt: Date, username: string, role: string, tokenSource?: string,
  ): Promise<CareResult> {
    const user = { username, role };
    try {
      const result = await this.realService.registerCare(cmd, { ...ctx, username: user.username });
      const durationMs = Date.now() - startedAt.getTime();
      await this.audit.record({
        eventType: 'ATENCION_COMPLETADA', username: user.username, entity: 'prescription', entityId: result.prescriptionId,
        outcome: 'OK', detail: { appointmentId: cmd.appointmentId, durationMs },
      });
      console.log(`[PROXY] ✔ operation completed in ${durationMs} ms (prescription #${result.prescriptionId})`);
      return {
        ...result,
        proxy: {
          interceptedBy: 'ClinicalCareServiceProxy',
          user: user.username,
          role: user.role,
          tokenSource,
          interceptedAt: startedAt.toISOString(),
          durationMs,
        },
      };
    } catch (err) {
      const durationMs = Date.now() - startedAt.getTime();
      await this.audit.record({
        eventType: 'ATENCION_FALLIDA', username: user.username, entity: 'appointment', entityId: cmd.appointmentId,
        outcome: 'FALLIDO',
        detail: { error: (err as Error).message, code: err instanceof AppError ? err.code : (err as { code?: string }).code, durationMs },
      });
      console.log(`[PROXY] ✖ the operation failed after ${durationMs} ms: ${(err as Error).message}`);
      throw err;
    }
  }
}
