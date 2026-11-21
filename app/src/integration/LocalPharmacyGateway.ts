import type { DispatchReceipt, PharmacyGateway, PrescriptionDispatch } from '../contracts/pharmacy';

/**
 * Implementación alternativa de PharmacyGateway: farmacia interna del hospital.
 * Cumple el mismo contrato que FarmaRedPharmacyAdapter, por lo que pueden
 * intercambiarse (PHARMACY_PROVIDER=local) sin tocar la lógica de negocio (LSP).
 */
export class LocalPharmacyGateway implements PharmacyGateway {
  readonly providerName = 'Farmacia interna';
  private counter = 0;

  async sendPrescription(rx: PrescriptionDispatch): Promise<DispatchReceipt> {
    if (!rx.items.length) throw new Error('La receta no tiene medicamentos');
    return {
      provider: this.providerName,
      reference: `LOCAL-${rx.prescriptionId}-${++this.counter}`,
      acceptedAt: new Date().toISOString(),
    };
  }
}
