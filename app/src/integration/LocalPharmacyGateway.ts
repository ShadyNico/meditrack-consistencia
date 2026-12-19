import type { DispatchReceipt, PharmacyGateway, PrescriptionDispatch } from '../contracts/pharmacy';

/**
 * Alternative PharmacyGateway implementation: the hospital's internal pharmacy.
 * It fulfils the same contract as FarmaRedPharmacyAdapter, so they can be
 * swapped (PHARMACY_PROVIDER=local) without touching business logic (LSP).
 */
export class LocalPharmacyGateway implements PharmacyGateway {
  readonly providerName = 'Internal pharmacy';
  private counter = 0;

  async sendPrescription(rx: PrescriptionDispatch): Promise<DispatchReceipt> {
    if (!rx.items.length) throw new Error('The prescription has no medicines');
    return {
      provider: this.providerName,
      reference: `LOCAL-${rx.prescriptionId}-${++this.counter}`,
      acceptedAt: new Date().toISOString(),
    };
  }
}
