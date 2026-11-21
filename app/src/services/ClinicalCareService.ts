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
 * SERVICIO REAL (sujeto real del Proxy).
 * Operación de negocio "Atención y prescripción" que involucra 4 tablas:
 *
 *   1. Bloquear la cita (appointments)            SELECT ... FOR UPDATE
 *   2. Verificar paciente y médico activos        (patients, doctors)
 *   3. Crear la receta                            INSERT prescriptions
 *   4. Registrar cada medicamento                 INSERT prescription_medicines
 *   5. Descontar inventario                       UPDATE medicines
 *   6. Cerrar la cita                             UPDATE appointments → completed
 *   7. COMMIT  → publicar evento PRESCRIPCION_REGISTRADA (Observer)
 *
 * Depende solo de abstracciones (DIP): TransactionRunner, repositorios y
 * EventPublisher se inyectan desde la raíz de composición.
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
    const createdBy = ctx.username ?? 'desconocido';

    const { result, trace } = await this.tx.run('Atención y prescripción', async (tx) => {
      // 1. Bloqueo pesimista de la cita
      tx.log(`SELECT ... FOR UPDATE sobre la cita #${cmd.appointmentId} (esperando bloqueo de fila)`);
      const appt = await this.appointments.lockForCare(tx.db, cmd.appointmentId);
      if (!appt) throw new NotFoundError(`La cita #${cmd.appointmentId} no existe`);
      tx.log(`Bloqueo obtenido. Cita #${appt.appointmentId} en estado '${appt.status}'`);

      // 2. Reglas de negocio
      if (appt.status !== 'scheduled') {
        throw new BusinessRuleError(
          `La cita #${appt.appointmentId} ya está '${appt.status}'. Una cita solo puede atenderse una vez.`,
        );
      }
      if (!appt.patientActive) throw new BusinessRuleError(`El paciente "${appt.patientName}" está inactivo`);
      if (!appt.doctorActive) throw new BusinessRuleError(`El médico "${appt.doctorName}" está inactivo`);
      tx.log(`Paciente "${appt.patientName}" y médico "${appt.doctorName}" verificados`);

      // 3. Receta
      const rx = await this.prescriptions.create(tx.db, {
        appointmentId: appt.appointmentId,
        diagnosis: cmd.diagnosis,
        notes: cmd.notes,
        createdBy,
      });
      tx.log(`INSERT prescriptions → receta #${rx.prescriptionId}`);

      // 4 y 5. Detalle + inventario
      const items: PrescriptionItem[] = [];
      for (const item of cmd.items) {
        await this.prescriptions.addItem(tx.db, rx.prescriptionId, item);
        tx.log(`INSERT prescription_medicines → medicamento #${item.medicineId} × ${item.quantity}`);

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

      // Ventana para demostrar concurrencia: se mantienen los bloqueos.
      if (cmd.holdMs && cmd.holdMs > 0) {
        tx.log(`pg_sleep(${cmd.holdMs / 1000}) — reteniendo los bloqueos para la prueba de aislamiento`);
        await tx.db.query('SELECT pg_sleep($1)', [cmd.holdMs / 1000]);
      }

      // Error provocado para demostrar ATOMICIDAD.
      if (cmd.simulateFailure) {
        tx.log('⚠ ERROR SIMULADO: ya se insertó la receta, su detalle y se descontó inventario');
        throw new SimulatedFailureError();
      }

      // 6. Cerrar la cita
      await this.appointments.markCompleted(tx.db, appt.appointmentId);
      tx.log(`UPDATE appointments → cita #${appt.appointmentId}: scheduled → completed`);

      return { appt, rx, items };
    });

    // 7. Solo después del COMMIT se notifica a los observadores.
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
