import type { Queryable } from '../contracts/database';
import type { PatientReader, PatientWriter } from '../contracts/repositories';
import type { Patient, PatientInput } from '../domain/types';

const COLUMNS = `patient_id AS "patientId", full_name AS "fullName", date_of_birth AS "dateOfBirth",
  gender, email, blood_group AS "bloodGroup", is_active AS "isActive",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

/** Single responsibility: SQL of the patients table. */
export class PgPatientRepository implements PatientReader, PatientWriter {
  async findAll(db: Queryable, opts: { includeInactive: boolean }): Promise<Patient[]> {
    const where = opts.includeInactive ? '' : 'WHERE is_active';
    const { rows } = await db.query<Patient>(`SELECT ${COLUMNS} FROM patients ${where} ORDER BY patient_id`);
    return rows;
  }

  async findById(db: Queryable, id: number): Promise<Patient | null> {
    const { rows } = await db.query<Patient>(`SELECT ${COLUMNS} FROM patients WHERE patient_id = $1`, [id]);
    return rows[0] ?? null;
  }

  async create(db: Queryable, p: PatientInput): Promise<Patient> {
    const { rows } = await db.query<Patient>(
      `INSERT INTO patients (full_name, date_of_birth, gender, email, blood_group)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
      [p.fullName, p.dateOfBirth, p.gender, p.email, p.bloodGroup],
    );
    return rows[0];
  }

  async update(db: Queryable, id: number, p: PatientInput): Promise<Patient | null> {
    const { rows } = await db.query<Patient>(
      `UPDATE patients
          SET full_name = $2, date_of_birth = $3, gender = $4, email = $5, blood_group = $6, updated_at = now()
        WHERE patient_id = $1
        RETURNING ${COLUMNS}`,
      [id, p.fullName, p.dateOfBirth, p.gender, p.email, p.bloodGroup],
    );
    return rows[0] ?? null;
  }

  async setActive(db: Queryable, id: number, active: boolean): Promise<Patient | null> {
    const { rows } = await db.query<Patient>(
      `UPDATE patients SET is_active = $2, updated_at = now() WHERE patient_id = $1 RETURNING ${COLUMNS}`,
      [id, active],
    );
    return rows[0] ?? null;
  }
}
