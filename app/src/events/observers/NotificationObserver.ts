import type { DomainEvent, EventObserver, PrescriptionRegisteredPayload } from '../../contracts/events';
import { PRESCRIPTION_REGISTERED } from '../../contracts/events';
import type { NotificationChannel } from '../../contracts/notifications';

/**
 * Observador 2: notifica al paciente por TODOS los canales configurados.
 * Recibe una lista de NotificationChannel: cualquier implementación sirve (LSP).
 */
export class NotificationObserver implements EventObserver {
  readonly name = 'NotificationObserver';

  constructor(private readonly channels: NotificationChannel[]) {}

  interestedIn(type: string): boolean {
    return type === PRESCRIPTION_REGISTERED;
  }

  async update(event: DomainEvent): Promise<string> {
    const p = event.payload as PrescriptionRegisteredPayload;
    const meds = p.items.map((i) => `${i.medicineName} (${i.quantity} u., ${i.dosage})`).join(', ');
    const notification = {
      to: p.patient.email ?? `paciente-${p.patient.id}`,
      subject: `Su receta #${p.prescriptionId} está lista`,
      body: `Hola ${p.patient.name}, ${p.doctor.name} registró su atención. Diagnóstico: ${p.diagnosis}. Medicamentos: ${meds}.`,
    };
    for (const channel of this.channels) await channel.send(notification);
    return `Paciente notificado por: ${this.channels.map((c) => c.channelName).join(', ')}`;
  }
}
