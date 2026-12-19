import type { Queryable } from '../contracts/database';
import type { AppointmentCareLock, AppointmentReader, AppointmentWriter } from '../contracts/repositories';
import type { Appointment, AppointmentForCare, AppointmentInput } from '../domain/types';

const SELECT = `SELECT a.appointment_id AS "appointmentId", a.patient_id AS "patientId", p.full_name AS "patientName",
  a.doctor_id AS "doctorId", d.full_name AS "doctorName", a.appointment_date AS "appointmentDate",
  to_char(a.appointment_time, 'HH24:MI') AS "appointmentTime", a.reason, a.status, a.completed_at AS "completedAt"
  FROM appointments a
  JOIN patients p ON p.patient_id = a.patient_id
  JOIN doctors d  ON d.doctor_id  = a.doctor_id`;

export class PgAppointmentRepository implements AppointmentReader, AppointmentWriter, AppointmentCareLock {
  async findAll(db: Queryable, filter: { status?: string }): Promise<Appointment[]> {
    if (filter.status) {
      const { rows } = await db.query<Appointment>(
        `${SELECT} WHERE a.status = $1 ORDER BY a.appointment_date, a.appointment_time`,
        [filter.status],
      );
      return rows;
    }
    const { rows } = await db.query<Appointment>(`${SELECT} ORDER BY a.appointment_date DESC, a.appointment_time DESC`);
    return rows;
  }

  async findById(db: Queryable, id: number): Promise<Appointment | null> {
    const { rows } = await db.query<Appointment>(`${SELECT} WHERE a.appointment_id = $1`, [id]);
    return rows[0] ?? null;
  }

  async create(db: Queryable, input: AppointmentInput): Promise<Appointment> {
    const { rows } = await db.query<{ id: number }>(
      `INSERT INTO appointments (patient_id, doctor_id, appointment_date, appointment_time, reason)
       VALUES ($1, $2, $3, $4, $5) RETURNING appointment_id AS id`,
      [input.patientId, input.doctorId, input.appointmentDate, input.appointmentTime, input.reason],
    );
    return (await this.findById(db, rows[0].id))!;
  }

  async cancel(db: Queryable, id: number): Promise<boolean> {
    const { rowCount } = await db.query(
      `UPDATE appointments SET status = 'cancelled' WHERE appointment_id = $1 AND status = 'scheduled'`,
      [id],
    );
    return (rowCount ?? 0) > 0;
  }

  /**
   * SELECT ... FOR UPDATE: locks the appointment row until COMMIT/ROLLBACK.
   * If another transaction already locked it, this one waits; once it gets the
   * lock (READ COMMITTED) it re-reads the committed version of the row.
   */
  async lockForCare(db: Queryable, id: number): Promise<AppointmentForCare | null> {
    const { rows } = await db.query<AppointmentForCare>(
      `SELECT a.appointment_id AS "appointmentId", a.status,
              a.patient_id AS "patientId", p.full_name AS "patientName", p.email AS "patientEmail",
              p.is_active AS "patientActive",
              a.doctor_id AS "doctorId", d.full_name AS "doctorName", d.is_active AS "doctorActive"
         FROM appointments a
         JOIN patients p ON p.patient_id = a.patient_id
         JOIN doctors d  ON d.doctor_id  = a.doctor_id
        WHERE a.appointment_id = $1
        FOR UPDATE OF a`,
      [id],
    );
    return rows[0] ?? null;
  }

  async markCompleted(db: Queryable, id: number): Promise<void> {
    await db.query(`UPDATE appointments SET status = 'completed', completed_at = now() WHERE appointment_id = $1`, [id]);
  }
}
