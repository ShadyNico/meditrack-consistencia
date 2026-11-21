import type { DispatchReceipt, PharmacyGateway, PrescriptionDispatch } from '../contracts/pharmacy';
import type { CircuitBreaker } from './CircuitBreaker';

/**
 * Envuelve cualquier PharmacyGateway con un Circuit Breaker.
 * Implementa el mismo contrato, así que el resto de la aplicación
 * no sabe que existe la protección (OCP + LSP).
 */
export class ResilientPharmacyGateway implements PharmacyGateway {
  constructor(
    private readonly inner: PharmacyGateway,
    private readonly breaker: CircuitBreaker,
  ) {}

  get providerName(): string {
    return this.inner.providerName;
  }

  sendPrescription(rx: PrescriptionDispatch): Promise<DispatchReceipt> {
    return this.breaker.execute(() => this.inner.sendPrescription(rx));
  }
}
