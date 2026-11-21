import type { CareCommand, CareOperations, CareResult, RequestContext } from '../contracts/care';
import type { AuditWriter, UserDirectory } from '../contracts/repositories';
import { AccessDeniedError, AppError, UnauthenticatedError } from '../domain/errors';
import type { Role } from '../domain/types';

/**
 * PATRÓN PROXY (proxy de protección + auditoría).
 *
 *   Cliente (CareController) → ClinicalCareServiceProxy → ClinicalCareService (servicio real)
 *
 * Implementa la MISMA interfaz que el servicio real (CareOperations), por lo
 * que el cliente no nota la diferencia. Antes de delegar:
 *   - identifica al usuario (cabecera X-User) y valida que exista y esté activo;
 *   - valida que su rol tenga permiso (solo DOCTOR o ADMIN pueden atender);
 *   - registra quién, cuándo y con qué resultado (tabla audit_log);
 *   - mide la duración de la operación.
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
    const who = ctx.username ?? '(anónimo)';
    console.log(`[PROXY] ${startedAt.toISOString()} usuario=${who} canal=${ctx.channel} → atención de la cita #${cmd.appointmentId}`);

    const user = ctx.username ? await this.users.findByUsername(ctx.username) : null;
    if (!user || !user.isActive) {
      await this.audit.record({
        eventType: 'ACCESO_DENEGADO', username: ctx.username, entity: 'appointment', entityId: cmd.appointmentId,
        outcome: 'DENEGADO', detail: { reason: 'Usuario inexistente o inactivo', channel: ctx.channel },
      });
      console.log(`[PROXY] ✖ acceso denegado: usuario "${who}" no reconocido`);
      throw new UnauthenticatedError();
    }
    if (!this.allowedRoles.includes(user.role)) {
      await this.audit.record({
        eventType: 'ACCESO_DENEGADO', username: user.username, entity: 'appointment', entityId: cmd.appointmentId,
        outcome: 'DENEGADO', detail: { reason: `Rol ${user.role} sin permiso`, channel: ctx.channel },
      });
      console.log(`[PROXY] ✖ acceso denegado: rol ${user.role} no puede registrar atenciones`);
      throw new AccessDeniedError(`El rol ${user.role} no puede registrar atenciones médicas. Roles permitidos: ${this.allowedRoles.join(', ')}`);
    }

    await this.audit.record({
      eventType: 'ATENCION_SOLICITADA', username: user.username, entity: 'appointment', entityId: cmd.appointmentId,
      outcome: 'AUTORIZADO',
      detail: { role: user.role, items: cmd.items.length, simulateFailure: !!cmd.simulateFailure, holdMs: cmd.holdMs ?? 0 },
    });
    console.log(`[PROXY] ✔ ${user.username} (${user.role}) autorizado; delegando al servicio real`);

    try {
      const result = await this.realService.registerCare(cmd, { ...ctx, username: user.username });
      const durationMs = Date.now() - startedAt.getTime();
      await this.audit.record({
        eventType: 'ATENCION_COMPLETADA', username: user.username, entity: 'prescription', entityId: result.prescriptionId,
        outcome: 'OK', detail: { appointmentId: cmd.appointmentId, durationMs },
      });
      console.log(`[PROXY] ✔ operación completada en ${durationMs} ms (receta #${result.prescriptionId})`);
      return {
        ...result,
        proxy: {
          interceptedBy: 'ClinicalCareServiceProxy',
          user: user.username,
          role: user.role,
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
      console.log(`[PROXY] ✖ la operación falló tras ${durationMs} ms: ${(err as Error).message}`);
      throw err;
    }
  }
}
