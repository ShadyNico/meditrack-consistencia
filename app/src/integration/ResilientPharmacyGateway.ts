import type { DispatchReceipt, PharmacyGateway, PrescriptionDispatch } from '../contracts/pharmacy';
import type { CircuitBreaker } from './CircuitBreaker';

/**
 * Wraps any PharmacyGateway with a Circuit Breaker.
 * It implements the same contract, so the rest of the application
 * does not know the protection exists (OCP + LSP).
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
