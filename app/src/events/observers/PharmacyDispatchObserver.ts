import type { DomainEvent, EventObserver, PrescriptionRegisteredPayload } from '../../contracts/events';
import { PRESCRIPTION_REGISTERED } from '../../contracts/events';
import type { PharmacyDispatchService } from '../../services/PharmacyDispatchService';

/**
 * Observer 4: sends the prescription to the external pharmacy
 * (through Circuit Breaker → Adapter → external service).
 * If it fails, the prescription is already committed and stays PENDIENTE (pending).
 */
export class PharmacyDispatchObserver implements EventObserver {
  readonly name = 'PharmacyDispatchObserver';

  constructor(private readonly dispatcher: PharmacyDispatchService) {}

  interestedIn(type: string): boolean {
    return type === PRESCRIPTION_REGISTERED;
  }

  async update(event: DomainEvent): Promise<string> {
    const p = event.payload as PrescriptionRegisteredPayload;
    const receipt = await this.dispatcher.dispatch(p.prescriptionId);
    return `Prescription #${p.prescriptionId} sent to ${receipt.provider} (tracking ${receipt.reference})`;
  }
}
