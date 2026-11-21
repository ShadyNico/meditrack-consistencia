import type { Queryable } from '../contracts/database';
import type { PrescriptionDispatchTracker, PrescriptionReader, PrescriptionWriter } from '../contracts/repositories';
import type { Prescription, PrescriptionItemInput } from '../domain/types';

const SELECT = `SELECT pr.prescription_id AS "prescriptionId", pr.appointment_id AS "appointmentId",
  a.patient_id AS "patientId", p.full_name AS "patientName", d.full_name AS "doctorName",
  pr.diagnosis, pr.notes, pr.created_by AS "createdBy", pr.dispatch_status AS "dispatchStatus",
  pr.dispatch_reference AS "dispatchReference", pr.created_at AS "createdAt",
  COALESCE((
    SELECT json_agg(json_build_object(
      'medicineId', pm.medicine_id, 'medicineName', m.name, 'quantity', pm.quantity,
      'dosage', pm.dosage, 'frequencyPerDay', pm.frequency_per_day, 'durationDays', pm.duration_days)
      ORDER BY pm.id)
      FROM prescription_medicines pm JOIN medicines m ON m.medicine_id = pm.medicine_id
     WHERE pm.prescription_id = pr.prescription_id), '[]'::json) AS items
  FROM prescriptions pr
  JOIN appointments a ON a.appointment_id = pr.appointment_id
  JOIN patients p ON p.patient_id = a.patient_id
  JOIN doctors d ON d.doctor_id = a.doctor_id`;

export class PgPrescriptionRepository implements PrescriptionWriter, PrescriptionReader, PrescriptionDispatchTracker {
  async create(
    db: Queryable,
    data: { appointmentId: number; diagnosis: string; notes: string | null; createdBy: string },
  ): Promise<{ prescriptionId: number; createdAt: string }> {
    const { rows } = await db.query<{ prescriptionId: number; createdAt: string }>(
      `INSERT INTO prescriptions (appointment_id, diagnosis, notes, created_by)
       VALUES ($1, $2, $3, $4)
       RETURNING prescription_id AS "prescriptionId", created_at AS "createdAt"`,
      [data.appointmentId, data.diagnosis, data.notes, data.createdBy],
    );
    return rows[0];
  }

  async addItem(db: Queryable, prescriptionId: number, item: PrescriptionItemInput): Promise<void> {
    await db.query(
      `INSERT INTO prescription_medicines (prescription_id, medicine_id, dosage, frequency_per_day, duration_days, quantity)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [prescriptionId, item.medicineId, item.dosage, item.frequencyPerDay, item.durationDays, item.quantity],
    );
  }

  async findRecent(db: Queryable, limit: number): Promise<Prescription[]> {
    const { rows } = await db.query<Prescription>(`${SELECT} ORDER BY pr.prescription_id DESC LIMIT $1`, [limit]);
    return rows;
  }

  async findById(db: Queryable, id: number): Promise<Prescription | null> {
    const { rows } = await db.query<Prescription>(`${SELECT} WHERE pr.prescription_id = $1`, [id]);
    return rows[0] ?? null;
  }

  async findPendingDispatch(db: Queryable): Promise<Prescription[]> {
    const { rows } = await db.query<Prescription>(
      `${SELECT} WHERE pr.dispatch_status = 'PENDIENTE' ORDER BY pr.prescription_id`,
    );
    return rows;
  }

  async markDispatched(db: Queryable, prescriptionId: number, reference: string): Promise<void> {
    await db.query(
      `UPDATE prescriptions SET dispatch_status = 'ENVIADA', dispatch_reference = $2 WHERE prescription_id = $1`,
      [prescriptionId, reference],
    );
  }
}
