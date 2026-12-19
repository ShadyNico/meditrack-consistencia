import type { CareCommand, CareOperations, CareResult, RequestContext } from '../contracts/care';
import type { TransactionRunner } from '../contracts/database';
import {
  PRESCRIPTION_REGISTERED,
  type EventPublisher,
  type PrescriptionRegisteredPayload,
} from '../contracts/events';
import type {
  AppointmentCareLock,
  MedicineCatalog,
  MedicineStock,
  PrescriptionWriter,
} from '../contracts/repositories';
import {
  BusinessRuleError,
  InsufficientStockError,
  NotFoundError,
  SimulatedFailureError,
} from '../domain/errors';
import type { PrescriptionItem } from '../domain/types';
import { CareCommandValidator } from './validation';

/**
 * REAL SERVICE (real subject of the Proxy).
 * "Care and prescription" business operation:
 *
 *   1. Lock the appointment                       SELECT ... FOR UPDATE
 *   2. Check that patient and doctor are active   (patients, doctors)
 *   3. Create the prescription                    INSERT prescriptions
 *   4. Register each medicine                     INSERT prescription_medicines
 *   5. Decrement the inventory                    UPDATE medicines
 *   6. Close the appointment                      UPDATE appointments → completed
 *   7. COMMIT  → publish event PRESCRIPCION_REGISTRADA (Observer)
 *
 * Depends only on abstractions (DIP): TransactionRunner, repositories and
 * EventPublisher are injected from the composition root.
 */
export class ClinicalCareService implements CareOperations {
  constructor(
    private readonly tx: TransactionRunner,
    private readonly appointments: AppointmentCareLock,
    private readonly prescriptions: PrescriptionWriter,
    private readonly medicineCatalog: MedicineCatalog,
    private readonly medicineStock: MedicineStock,
    private readonly events: EventPublisher,
    private readonly validator: CareCommandValidator,
  ) {}

  async registerCare(cmd: CareCommand, ctx: RequestContext): Promise<CareResult> {
    this.validator.validate(cmd);
    const createdBy = ctx.username ?? 'unknown';

    const { result, trace } = await this.tx.run('Care and prescription', async (tx) => {
      // 1. Pessimistic lock on the appointment
      tx.log(`SELECT ... FOR UPDATE on appointment #${cmd.appointmentId} (waiting for the row lock)`);
      const appt = await this.appointments.lockForCare(tx.db, cmd.appointmentId);
      if (!appt) throw new NotFoundError(`Appointment #${cmd.appointmentId} does not exist`);
      tx.log(`Lock acquired. Appointment #${appt.appointmentId} has status '${appt.status}'`);

      // 2. Business rules
      if (appt.status !== 'scheduled') {
        throw new BusinessRuleError(
          `Appointment #${appt.appointmentId} is already '${appt.status}'. An appointment can only be attended once.`,
        );
      }
      if (!appt.patientActive) throw new BusinessRuleError(`Patient "${appt.patientName}" is inactive`);
      if (!appt.doctorActive) throw new BusinessRuleError(`Doctor "${appt.doctorName}" is inactive`);
      tx.log(`Patient "${appt.patientName}" and doctor "${appt.doctorName}" verified`);

      // 3. Prescription
      const rx = await this.prescriptions.create(tx.db, {
        appointmentId: appt.appointmentId,
        diagnosis: cmd.diagnosis,
        notes: cmd.notes,
        createdBy,
      });
      tx.log(`INSERT prescriptions → prescription #${rx.prescriptionId}`);

      // 4 and 5. Items + inventory
      const items: PrescriptionItem[] = [];
      for (const item of cmd.items) {
        await this.prescriptions.addItem(tx.db, rx.prescriptionId, item);
        tx.log(`INSERT prescription_medicines → medicine #${item.medicineId} × ${item.quantity}`);

        const updated = await this.medicineStock.decrementStock(tx.db, item.medicineId, item.quantity);
        if (!updated) {
          const current = await this.medicineCatalog.findById(tx.db, item.medicineId);
          throw new InsufficientStockError(current?.name ?? `#${item.medicineId}`, item.quantity, current?.stockQuantity ?? 0);
        }
        tx.log(
          `UPDATE medicines → "${updated.name}" stock ${updated.stockQuantity + item.quantity} → ${updated.stockQuantity}`,
        );
        items.push({ ...item, medicineName: updated.name });
      }

      // Window to demonstrate concurrency: the locks are held.
      if (cmd.holdMs && cmd.holdMs > 0) {
        tx.log(`pg_sleep(${cmd.holdMs / 1000}) — holding the locks for the isolation test`);
        await tx.db.query('SELECT pg_sleep($1)', [cmd.holdMs / 1000]);
      }

      // Deliberate error to demonstrate ATOMICITY.
      if (cmd.simulateFailure) {
        tx.log('⚠ SIMULATED ERROR: the prescription and its items were inserted and the inventory decremented');
        throw new SimulatedFailureError();
      }

      // 6. Close the appointment
      await this.appointments.markCompleted(tx.db, appt.appointmentId);
      tx.log(`UPDATE appointments → appointment #${appt.appointmentId}: scheduled → completed`);

      return { appt, rx, items };
    });

    // 7. Observers are notified only after the COMMIT.
    const payload: PrescriptionRegisteredPayload = {
      prescriptionId: result.rx.prescriptionId,
      appointmentId: result.appt.appointmentId,
      diagnosis: cmd.diagnosis,
      createdBy,
      patient: { id: result.appt.patientId, name: result.appt.patientName, email: result.appt.patientEmail },
      doctor: { id: result.appt.doctorId, name: result.appt.doctorName },
      items: result.items.map((i) => ({
        medicineId: i.medicineId,
        medicineName: i.medicineName,
        quantity: i.quantity,
        dosage: i.dosage,
      })),
    };
    const reactions = await this.events.publish({
      type: PRESCRIPTION_REGISTERED,
      occurredAt: new Date().toISOString(),
      payload,
    });

    return {
      prescriptionId: result.rx.prescriptionId,
      appointmentId: result.appt.appointmentId,
      patientName: result.appt.patientName,
      doctorName: result.appt.doctorName,
      items: result.items,
      trace,
      reactions,
    };
  }
}
