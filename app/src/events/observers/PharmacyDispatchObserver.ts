import type { DomainEvent, EventObserver, PrescriptionRegisteredPayload } from '../../contracts/events';
import { PRESCRIPTION_REGISTERED } from '../../contracts/events';
import type { PharmacyDispatchService } from '../../services/PharmacyDispatchService';

/**
 * Observador 4: envía la receta a la farmacia externa
 * (a través de Circuit Breaker → Adapter → servicio externo).
 * Si falla, la receta ya está confirmada en BD y queda PENDIENTE de envío.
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
    return `Receta #${p.prescriptionId} enviada a ${receipt.provider} (guía ${receipt.reference})`;
  }
}
