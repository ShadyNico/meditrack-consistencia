import type { DomainEvent, EventObserver, PrescriptionRegisteredPayload } from '../../contracts/events';
import { PRESCRIPTION_REGISTERED } from '../../contracts/events';
import type { NotificationChannel } from '../../contracts/notifications';

/**
 * Observer 2: notifies the patient through ALL configured channels.
 * Receives a list of NotificationChannel: any implementation works (LSP).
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
      to: p.patient.email ?? `patient-${p.patient.id}`,
      subject: `Your prescription #${p.prescriptionId} is ready`,
      body: `Hello ${p.patient.name}, ${p.doctor.name} registered your visit. Diagnosis: ${p.diagnosis}. Medicines: ${meds}.`,
    };
    for (const channel of this.channels) await channel.send(notification);
    return `Patient notified by: ${this.channels.map((c) => c.channelName).join(', ')}`;
  }
}
