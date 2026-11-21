import type { Queryable } from '../contracts/database';
import type { DoctorReader } from '../contracts/repositories';
import type { Doctor } from '../domain/types';

const SELECT = `SELECT d.doctor_id AS "doctorId", d.full_name AS "fullName", d.specialization,
  d.email, dep.name AS "departmentName", d.is_active AS "isActive"
  FROM doctors d JOIN departments dep ON dep.department_id = d.department_id`;

export class PgDoctorRepository implements DoctorReader {
  async findAll(db: Queryable): Promise<Doctor[]> {
    const { rows } = await db.query<Doctor>(`${SELECT} ORDER BY d.doctor_id`);
    return rows;
  }

  async findById(db: Queryable, id: number): Promise<Doctor | null> {
    const { rows } = await db.query<Doctor>(`${SELECT} WHERE d.doctor_id = $1`, [id]);
    return rows[0] ?? null;
  }
}
