import type { CareCommand, CareOperations } from '../contracts/care';
import type { Queryable, TraceStep, TransactionRunner } from '../contracts/database';
import type { AppointmentWriter, MedicineStock } from '../contracts/repositories';
import { AppError } from '../domain/errors';
import type { ConsistencyChecker } from './ConsistencyChecker';

// Catalog ids seeded in database/02_seed.sql
const MED = { PARACETAMOL: 1, IBUPROFENO: 2, AMOXICILINA: 3, INSULINA: 7 } as const;

interface Outcome {
  client: string;
  ok: boolean;
  durationMs: number;
  message: string;
  code?: string;
  prescriptionId?: number;
  trace: TraceStep[];
}

/**
 * Reproducible scenarios that demonstrate the ACID properties.
 * All of them use the SAME business operation through the Proxy.
 */
export class DemoScenarioService {
  constructor(
    private readonly db: Queryable,
    private readonly tx: TransactionRunner,
    private readonly care: CareOperations,
    private readonly appointments: AppointmentWriter,
    private readonly stock: MedicineStock,
    private readonly checker: ConsistencyChecker,
  ) {}

  // ------------------------------------------------------------------
  // Normal operation → COMMIT
  // ------------------------------------------------------------------
  async normal() {
    const appt = await this.newAppointment(5, 1, 'Demo: normal operation');
    const before = await this.snapshot(appt, [MED.PARACETAMOL, MED.IBUPROFENO]);
    const result = await this.care.registerCare(
      this.command(appt, [
        { medicineId: MED.PARACETAMOL, quantity: 10 },
        { medicineId: MED.IBUPROFENO, quantity: 6 },
      ], { diagnosis: 'Acute low back pain' }),
      { username: 'dra.reyes', channel: 'demo-normal' },
    );
    const after = await this.snapshot(appt, [MED.PARACETAMOL, MED.IBUPROFENO]);
    return { appointmentId: appt, before, after, result };
  }

  // ------------------------------------------------------------------
  // ATOMICITY → error halfway through the transaction → ROLLBACK
  // ------------------------------------------------------------------
  async atomicity() {
    const appt = await this.newAppointment(7, 5, 'Demo: atomicity');
    const meds = [MED.PARACETAMOL, MED.AMOXICILINA];
    const before = await this.snapshot(appt, meds);
    let outcome: Outcome;
    try {
      const r = await this.timed('Client', () =>
        this.care.registerCare(
          this.command(appt, [
            { medicineId: MED.PARACETAMOL, quantity: 12 },
            { medicineId: MED.AMOXICILINA, quantity: 21 },
          ], { diagnosis: 'Bacterial pharyngitis', simulateFailure: true }),
          { username: 'dra.reyes', channel: 'demo-atomicity' },
        ),
      );
      outcome = r;
    } catch (e) {
      outcome = e as Outcome;
    }
    const after = await this.snapshot(appt, meds);
    const unchanged = JSON.stringify(before) === JSON.stringify(after);
    return {
      appointmentId: appt,
      before,
      after,
      outcome,
      atomicityHeld: unchanged && !outcome.ok,
      explanation: unchanged
        ? 'The prescription, its items and the inventory decrement ran inside the transaction, but the error caused a ROLLBACK: the database is exactly as before (all or nothing).'
        : 'WARNING: the state changed; atomicity was NOT honoured.',
    };
  }

  // ------------------------------------------------------------------
  // CONSISTENCY → operations that would violate rules are rejected
  // ------------------------------------------------------------------
  async consistency() {
    const before = await this.checker.check();
    const attempts: Array<{ attempt: string; rule: string; ok: boolean; rejectedBy: string; message: string }> = [];

    const tryTx = async (attempt: string, rule: string, work: (db: Queryable) => Promise<unknown>) => {
      try {
        await this.tx.run(`Consistency: ${attempt}`, async (t) => {
          await work(t.db);
        });
        attempts.push({ attempt, rule, ok: true, rejectedBy: '-', message: 'It was executed (it should not)' });
      } catch (err) {
        attempts.push({ attempt, rule, ok: false, ...this.describeRejection(err) });
      }
    };

    await tryTx('Make the Ibuprofen stock negative', 'CHECK chk_stock_non_negative (stock >= 0)', (db) =>
      db.query('UPDATE medicines SET stock_quantity = stock_quantity - (stock_quantity + 5) WHERE medicine_id = $1', [MED.IBUPROFENO]),
    );
    await tryTx('Create a prescription for a missing appointment (#999999)', 'FOREIGN KEY prescriptions → appointments', (db) =>
      db.query(`INSERT INTO prescriptions (appointment_id, diagnosis, created_by) VALUES (999999, 'x', 'demo')`),
    );
    await tryTx('Prescribe a missing medicine (#99999)', 'FOREIGN KEY prescription_medicines → medicines', async (db) => {
      const appt = await this.newAppointment(3, 3, 'Demo: consistency', db);
      const { rows } = await db.query(
        `INSERT INTO prescriptions (appointment_id, diagnosis, created_by) VALUES ($1, 'x', 'demo') RETURNING prescription_id`,
        [appt],
      );
      await db.query(
        `INSERT INTO prescription_medicines (prescription_id, medicine_id, dosage, frequency_per_day, duration_days, quantity)
         VALUES ($1, 99999, '1 tab', 1, 1, 1)`,
        [rows[0].prescription_id],
      );
    });
    await tryTx('Register a quantity of 0', 'CHECK chk_quantity_positive (quantity > 0)', async (db) => {
      const appt = await this.newAppointment(3, 3, 'Demo: consistency', db);
      const { rows } = await db.query(
        `INSERT INTO prescriptions (appointment_id, diagnosis, created_by) VALUES ($1, 'x', 'demo') RETURNING prescription_id`,
        [appt],
      );
      await db.query(
        `INSERT INTO prescription_medicines (prescription_id, medicine_id, dosage, frequency_per_day, duration_days, quantity)
         VALUES ($1, $2, '1 tab', 1, 1, 0)`,
        [rows[0].prescription_id, MED.PARACETAMOL],
      );
    });
    await tryTx('Create a second prescription for appointment #1', 'UNIQUE prescriptions.appointment_id (1 prescription per appointment)', (db) =>
      db.query(`INSERT INTO prescriptions (appointment_id, diagnosis, created_by) VALUES (1, 'duplicate', 'demo')`),
    );

    // Business rules validated by the application inside the transaction
    const businessAttempt = async (attempt: string, rule: string, fn: () => Promise<unknown>) => {
      try {
        await fn();
        attempts.push({ attempt, rule, ok: true, rejectedBy: '-', message: 'It was executed (it should not)' });
      } catch (err) {
        attempts.push({ attempt, rule, ok: false, ...this.describeRejection(err) });
      }
    };
    await businessAttempt('Prescribe 9999 units of Amoxicillin', 'Business rule: do not dispense more than the stock', async () => {
      const appt = await this.newAppointment(4, 4, 'Demo: consistency');
      await this.care.registerCare(this.command(appt, [{ medicineId: MED.AMOXICILINA, quantity: 9999 }]), {
        username: 'dra.reyes', channel: 'demo-consistency',
      });
    });
    await businessAttempt('Attend appointment #1 again (already completed)', 'Business rule: an appointment is attended only once', () =>
      this.care.registerCare(this.command(1, [{ medicineId: MED.PARACETAMOL, quantity: 1 }]), {
        username: 'dra.reyes', channel: 'demo-consistency',
      }),
    );

    const after = await this.checker.check();
    return {
      before,
      attempts,
      after,
      consistent: before.valid && after.valid && attempts.every((a) => !a.ok),
      explanation:
        'Every invalid attempt was rejected by a PostgreSQL constraint (CHECK, FOREIGN KEY, UNIQUE) or by a business rule, and its transaction was rolled back. The database went from one valid state to another valid state.',
    };
  }

  // ------------------------------------------------------------------
  // ISOLATION → two concurrent clients on the same resource
  // ------------------------------------------------------------------
  async isolation(scenario: 'same-appointment' | 'last-unit', holdMs = 2000) {
    if (scenario === 'same-appointment') {
      const appt = await this.newAppointment(6, 2, 'Demo: isolation (same appointment)');
      const before = await this.snapshot(appt, [MED.PARACETAMOL]);
      const outcomes = await Promise.all([
        this.attempt('Client A (dra.reyes)', 'dra.reyes', this.command(appt, [{ medicineId: MED.PARACETAMOL, quantity: 2 }], { holdMs })),
        this.attempt('Client B (dr.mendez)', 'dr.mendez', this.command(appt, [{ medicineId: MED.PARACETAMOL, quantity: 2 }], { holdMs })),
      ]);
      const after = await this.snapshot(appt, [MED.PARACETAMOL]);
      return {
        scenario,
        resource: `Appointment #${appt}`,
        before,
        after,
        outcomes,
        consistent: outcomes.filter((o) => o.ok).length === 1 && after.prescriptionsForAppointment === 1,
        explanation:
          'Both clients try to attend the SAME appointment at the same time. The first one gets the lock with SELECT ... FOR UPDATE and the second one waits. When the first commits, the second gets the lock, re-reads the row (READ COMMITTED) and sees the status "completed", so the business rule rejects it and it rolls back. Result: a single prescription, and the stock is decremented only once.',
      };
    }

    // last-unit: 1 unit of insulin is left and two doctors prescribe it at the same time
    await this.stock.setStock(this.db, MED.INSULINA, 1);
    const apptA = await this.newAppointment(4, 4, 'Demo: isolation (last unit) A');
    const apptB = await this.newAppointment(8, 4, 'Demo: isolation (last unit) B');
    const before = await this.snapshot(apptA, [MED.INSULINA]);
    const outcomes = await Promise.all([
      this.attempt('Client A (dra.reyes)', 'dra.reyes', this.command(apptA, [{ medicineId: MED.INSULINA, quantity: 1 }], { holdMs, diagnosis: 'Type 1 diabetes' })),
      this.attempt('Client B (dr.mendez)', 'dr.mendez', this.command(apptB, [{ medicineId: MED.INSULINA, quantity: 1 }], { holdMs, diagnosis: 'Type 1 diabetes' })),
    ]);
    const after = await this.snapshot(apptA, [MED.INSULINA]);
    const finalStock = (after.stock as Record<string, number>)['Insulina glargina 100 UI'];
    return {
      scenario,
      resource: 'Insulina glargina 100 UI (stock = 1)',
      before,
      after,
      outcomes,
      consistent: outcomes.filter((o) => o.ok).length === 1 && finalStock === 0,
      explanation:
        'Two different appointments prescribe the LAST unit of the same medicine at the same time. The conditional UPDATE (stock_quantity >= quantity) locks the medicine row and the second transaction waits. After the first COMMIT, PostgreSQL re-evaluates the condition with the stock already at 0, updates no row and the application raises "insufficient stock" → ROLLBACK. The stock never becomes negative and only one unit is dispensed.',
    };
  }

  // ------------------------------------------------------------------
  // helpers
  // ------------------------------------------------------------------
  private async attempt(client: string, username: string, cmd: CareCommand): Promise<Outcome> {
    try {
      return await this.timed(client, () => this.care.registerCare(cmd, { username, channel: 'demo-isolation' }));
    } catch (e) {
      return e as Outcome;
    }
  }

  /** Runs the function and returns an Outcome (throws the Outcome on failure). */
  private async timed(client: string, fn: () => Promise<{ prescriptionId: number; trace: TraceStep[] }>): Promise<Outcome> {
    const start = Date.now();
    try {
      const r = await fn();
      return { client, ok: true, durationMs: Date.now() - start, message: `COMMIT: prescription #${r.prescriptionId} created`, prescriptionId: r.prescriptionId, trace: r.trace };
    } catch (err) {
      const failure: Outcome = {
        client,
        ok: false,
        durationMs: Date.now() - start,
        message: (err as Error).message,
        code: err instanceof AppError ? err.code : (err as { code?: string }).code,
        trace: (err as { trace?: TraceStep[] }).trace ?? [],
      };
      throw failure;
    }
  }

  private command(
    appointmentId: number,
    items: Array<{ medicineId: number; quantity: number }>,
    extra: Partial<CareCommand> = {},
  ): CareCommand {
    return {
      appointmentId,
      diagnosis: 'Demo diagnosis',
      notes: 'Generated by the demo scenario',
      items: items.map((i) => ({ ...i, dosage: '1 tablet', frequencyPerDay: 2, durationDays: 5 })),
      ...extra,
    };
  }

  /** Creates a scheduled appointment in a free slot (retries if the slot is taken). */
  private async newAppointment(patientId: number, doctorId: number, reason: string, txDb?: Queryable): Promise<number> {
    const db = txDb ?? this.db;
    for (let i = 0; i < 20; i++) {
      const days = 30 + Math.floor(Math.random() * 600);
      const hour = 7 + Math.floor(Math.random() * 12);
      const minute = Math.random() < 0.5 ? '00' : '30';
      const date = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
      try {
        // Inside a transaction a SAVEPOINT allows retrying when the slot is taken
        if (txDb) await txDb.query('SAVEPOINT new_appt');
        const a = await this.appointments.create(db, {
          patientId, doctorId, appointmentDate: date, appointmentTime: `${String(hour).padStart(2, '0')}:${minute}`, reason,
        });
        if (txDb) await txDb.query('RELEASE SAVEPOINT new_appt');
        return a.appointmentId;
      } catch (err) {
        if ((err as { code?: string }).code !== '23505') throw err;
        if (txDb) await txDb.query('ROLLBACK TO SAVEPOINT new_appt');
      }
    }
    throw new Error('No free slot found for the demo appointment');
  }

  private async snapshot(appointmentId: number, medicineIds: number[]) {
    const { rows } = await this.db.query(
      `SELECT
         (SELECT count(*) FROM prescriptions) AS "totalPrescriptions",
         (SELECT count(*) FROM prescription_medicines) AS "totalPrescriptionItems",
         (SELECT count(*) FROM prescriptions WHERE appointment_id = $1) AS "prescriptionsForAppointment",
         (SELECT status FROM appointments WHERE appointment_id = $1) AS "appointmentStatus",
         (SELECT json_object_agg(name, stock_quantity ORDER BY medicine_id) FROM medicines WHERE medicine_id = ANY($2::int[])) AS stock`,
      [appointmentId, medicineIds],
    );
    return rows[0] as {
      totalPrescriptions: number;
      totalPrescriptionItems: number;
      prescriptionsForAppointment: number;
      appointmentStatus: string;
      stock: Record<string, number>;
    };
  }

  private describeRejection(err: unknown): { rejectedBy: string; message: string } {
    const e = err as { code?: string; constraint?: string; message: string };
    if (err instanceof AppError) return { rejectedBy: `Application (${err.code})`, message: err.message };
    const kind: Record<string, string> = {
      '23514': 'PostgreSQL CHECK',
      '23503': 'PostgreSQL FOREIGN KEY',
      '23505': 'PostgreSQL UNIQUE',
      '23502': 'PostgreSQL NOT NULL',
    };
    return {
      rejectedBy: `${kind[e.code ?? ''] ?? 'PostgreSQL'}${e.constraint ? ` (${e.constraint})` : ''}`,
      message: e.message,
    };
  }
}
