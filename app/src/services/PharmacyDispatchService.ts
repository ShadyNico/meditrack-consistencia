import type { Queryable } from '../contracts/database';
import type { DispatchReceipt, PharmacyGateway, PrescriptionDispatch } from '../contracts/pharmacy';
import type { PrescriptionDispatchTracker, PrescriptionReader } from '../contracts/repositories';
import { NotFoundError } from '../domain/errors';
import type { Prescription } from '../domain/types';

/** Sends committed prescriptions to the pharmacy and marks their dispatch status. */
export class PharmacyDispatchService {
  constructor(
    private readonly db: Queryable,
    private readonly gateway: PharmacyGateway,
    private readonly reader: PrescriptionReader,
    private readonly tracker: PrescriptionDispatchTracker,
  ) {}

  async dispatch(prescriptionId: number): Promise<DispatchReceipt> {
    const rx = await this.reader.findById(this.db, prescriptionId);
    if (!rx) throw new NotFoundError(`Prescription #${prescriptionId} does not exist`);
    const receipt = await this.gateway.sendPrescription(this.toDispatch(rx));
    await this.tracker.markDispatched(this.db, rx.prescriptionId, receipt.reference);
    return receipt;
  }

  /** Retries prescriptions left PENDIENTE (pending), e.g. while the circuit was open. */
  async dispatchPending(): Promise<Array<{ prescriptionId: number; ok: boolean; message: string }>> {
    const pending = await this.reader.findPendingDispatch(this.db);
    const results = [];
    for (const rx of pending) {
      try {
        const r = await this.gateway.sendPrescription(this.toDispatch(rx));
        await this.tracker.markDispatched(this.db, rx.prescriptionId, r.reference);
        results.push({ prescriptionId: rx.prescriptionId, ok: true, message: `Sent (tracking ${r.reference})` });
      } catch (err) {
        results.push({ prescriptionId: rx.prescriptionId, ok: false, message: (err as Error).message });
      }
    }
    return results;
  }

  /** Test call (does not touch the DB) to demonstrate the Circuit Breaker. */
  sendTestOrder(): Promise<DispatchReceipt> {
    return this.gateway.sendPrescription({
      prescriptionId: 999999,
      patientId: 0,
      patientName: 'TEST',
      issuedAt: new Date(),
      items: [{ medicineId: 1, medicineName: 'Paracetamol 500 mg', quantity: 1, dosage: '500 mg' }],
    });
  }

  private toDispatch(rx: Prescription): PrescriptionDispatch {
    return {
      prescriptionId: rx.prescriptionId,
      patientId: rx.patientId,
      patientName: rx.patientName,
      issuedAt: new Date(rx.createdAt),
      items: rx.items.map((i) => ({
        medicineId: i.medicineId,
        medicineName: i.medicineName,
        quantity: i.quantity,
        dosage: i.dosage,
      })),
    };
  }
}
