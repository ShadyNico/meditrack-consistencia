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
 * Verifica las reglas que la base debe cumplir SIEMPRE (antes y después de
 * cada transacción). Un estado válido tiene 0 violaciones en todas.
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
      { rule: 'Ningún medicamento con stock negativo', violations: r.negative_stock },
      { rule: 'Toda cantidad recetada es mayor que cero', violations: r.non_positive_quantity },
      { rule: 'Toda cita completada tiene su receta', violations: r.completed_without_rx },
      { rule: 'Toda receta pertenece a una cita completada', violations: r.rx_on_open_appointment },
      { rule: 'Toda receta tiene al menos un medicamento', violations: r.rx_without_items },
      { rule: 'Todo detalle referencia un medicamento existente (FK)', violations: r.orphan_items },
      { rule: 'Ningún médico con dos citas en el mismo horario', violations: r.double_booked_slots },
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
