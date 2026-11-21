import type { DomainEvent, EventObserver, PrescriptionRegisteredPayload } from '../../contracts/events';
import { PRESCRIPTION_REGISTERED } from '../../contracts/events';
import type { AuditWriter } from '../../contracts/repositories';

/** Observador 1: deja constancia del evento en la tabla audit_log. */
export class AuditObserver implements EventObserver {
  readonly name = 'AuditObserver';

  constructor(private readonly audit: AuditWriter) {}

  interestedIn(type: string): boolean {
    return type === PRESCRIPTION_REGISTERED;
  }

  async update(event: DomainEvent): Promise<string> {
    const p = event.payload as PrescriptionRegisteredPayload;
    await this.audit.record({
      eventType: event.type,
      username: p.createdBy,
      entity: 'prescription',
      entityId: p.prescriptionId,
      outcome: 'OK',
      detail: { appointmentId: p.appointmentId, patient: p.patient.name, items: p.items.length },
    });
    return `Evento registrado en audit_log (receta #${p.prescriptionId})`;
  }
}
