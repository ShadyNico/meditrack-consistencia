import type { Queryable } from '../contracts/database';

export interface InvariantResult {
  rule: string;
  violations: number;
}

export interface ConsistencyReport {
  checkedAt: string;
  valid: boolean;
  invariants: InvariantResult[];
  totals: Record<string, number>;
}

/**
 * Checks the rules the database must ALWAYS satisfy (before and after
 * every transaction). A valid state has 0 violations in all of them.
 */
export class ConsistencyChecker {
  constructor(private readonly db: Queryable) {}

  async check(): Promise<ConsistencyReport> {
    const { rows } = await this.db.query(`
      SELECT
        (SELECT count(*) FROM medicines WHERE stock_quantity < 0) AS negative_stock,
        (SELECT count(*) FROM prescription_medicines WHERE quantity <= 0) AS non_positive_quantity,
        (SELECT count(*) FROM appointments a WHERE a.status = 'completed'
            AND NOT EXISTS (SELECT 1 FROM prescriptions p WHERE p.appointment_id = a.appointment_id)) AS completed_without_rx,
        (SELECT count(*) FROM prescriptions p JOIN appointments a ON a.appointment_id = p.appointment_id
            WHERE a.status <> 'completed') AS rx_on_open_appointment,
        (SELECT count(*) FROM prescriptions p WHERE NOT EXISTS
            (SELECT 1 FROM prescription_medicines pm WHERE pm.prescription_id = p.prescription_id)) AS rx_without_items,
        (SELECT count(*) FROM prescription_medicines pm LEFT JOIN medicines m ON m.medicine_id = pm.medicine_id
            WHERE m.medicine_id IS NULL) AS orphan_items,
        (SELECT count(*) FROM (SELECT doctor_id, appointment_date, appointment_time FROM appointments
            GROUP BY 1, 2, 3 HAVING count(*) > 1) d) AS double_booked_slots,
        (SELECT count(*) FROM patients) AS patients,
        (SELECT count(*) FROM appointments) AS appointments,
        (SELECT count(*) FROM prescriptions) AS prescriptions,
        (SELECT count(*) FROM prescription_medicines) AS prescription_items,
        (SELECT COALESCE(sum(stock_quantity), 0) FROM medicines) AS total_stock
    `);
    const r = rows[0];
    const invariants: InvariantResult[] = [
      { rule: 'No medicine has negative stock', violations: r.negative_stock },
      { rule: 'Every prescribed quantity is greater than zero', violations: r.non_positive_quantity },
      { rule: 'Every completed appointment has its prescription', violations: r.completed_without_rx },
      { rule: 'Every prescription belongs to a completed appointment', violations: r.rx_on_open_appointment },
      { rule: 'Every prescription has at least one medicine', violations: r.rx_without_items },
      { rule: 'Every item references an existing medicine (FK)', violations: r.orphan_items },
      { rule: 'No doctor has two appointments in the same slot', violations: r.double_booked_slots },
    ];
    return {
      checkedAt: new Date().toISOString(),
      valid: invariants.every((i) => i.violations === 0),
      invariants,
      totals: {
        patients: r.patients,
        appointments: r.appointments,
        prescriptions: r.prescriptions,
        prescriptionItems: r.prescription_items,
        totalStock: r.total_stock,
      },
    };
  }
}
