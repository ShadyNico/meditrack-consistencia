import type { CareCommand, CareOperations } from '../contracts/care';
import type { Queryable, TraceStep, TransactionRunner } from '../contracts/database';
import type { AppointmentWriter, MedicineStock } from '../contracts/repositories';
import { AppError } from '../domain/errors';
import type { ConsistencyChecker } from './ConsistencyChecker';

// IDs del catálogo sembrado en database/02_seed.sql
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
 * Escenarios reproducibles para demostrar las propiedades ACID.
 * Todos usan la MISMA operación de negocio a través del Proxy.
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
  // Operación normal → COMMIT
  // ------------------------------------------------------------------
  async normal() {
    const appt = await this.newAppointment(5, 1, 'Demo: operación normal');
    const before = await this.snapshot(appt, [MED.PARACETAMOL, MED.IBUPROFENO]);
    const result = await this.care.registerCare(
      this.command(appt, [
        { medicineId: MED.PARACETAMOL, quantity: 10 },
        { medicineId: MED.IBUPROFENO, quantity: 6 },
      ], { diagnosis: 'Lumbalgia aguda' }),
      { username: 'dra.reyes', channel: 'demo-normal' },
    );
    const after = await this.snapshot(appt, [MED.PARACETAMOL, MED.IBUPROFENO]);
    return { appointmentId: appt, before, after, result };
  }

  // ------------------------------------------------------------------
  // ATOMICIDAD → error a mitad de la transacción → ROLLBACK
  // ------------------------------------------------------------------
  async atomicity() {
    const appt = await this.newAppointment(7, 5, 'Demo: atomicidad');
    const meds = [MED.PARACETAMOL, MED.AMOXICILINA];
    const before = await this.snapshot(appt, meds);
    let outcome: Outcome;
    try {
      const r = await this.timed('Cliente', () =>
        this.care.registerCare(
          this.command(appt, [
            { medicineId: MED.PARACETAMOL, quantity: 12 },
            { medicineId: MED.AMOXICILINA, quantity: 21 },
          ], { diagnosis: 'Faringitis bacteriana', simulateFailure: true }),
          { username: 'dra.reyes', channel: 'demo-atomicidad' },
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
        ? 'La receta, su detalle y el descuento de inventario se ejecutaron dentro de la transacción, pero el error provocó ROLLBACK: la base quedó exactamente igual que antes (todo o nada).'
        : 'ATENCIÓN: el estado cambió; la atomicidad NO se cumplió.',
    };
  }

  // ------------------------------------------------------------------
  // CONSISTENCIA → operaciones que violarían reglas son rechazadas
  // ------------------------------------------------------------------
  async consistency() {
    const before = await this.checker.check();
    const attempts: Array<{ attempt: string; rule: string; ok: boolean; rejectedBy: string; message: string }> = [];

    const tryTx = async (attempt: string, rule: string, work: (db: Queryable) => Promise<unknown>) => {
      try {
        await this.tx.run(`Consistencia: ${attempt}`, async (t) => {
          await work(t.db);
        });
        attempts.push({ attempt, rule, ok: true, rejectedBy: '-', message: 'Se ejecutó (no debería)' });
      } catch (err) {
        attempts.push({ attempt, rule, ok: false, ...this.describeRejection(err) });
      }
    };

    await tryTx('Dejar el stock de Ibuprofeno en negativo', 'CHECK chk_stock_non_negative (stock >= 0)', (db) =>
      db.query('UPDATE medicines SET stock_quantity = stock_quantity - (stock_quantity + 5) WHERE medicine_id = $1', [MED.IBUPROFENO]),
    );
    await tryTx('Crear receta para una cita inexistente (#999999)', 'FOREIGN KEY prescriptions → appointments', (db) =>
      db.query(`INSERT INTO prescriptions (appointment_id, diagnosis, created_by) VALUES (999999, 'x', 'demo')`),
    );
    await tryTx('Recetar un medicamento inexistente (#99999)', 'FOREIGN KEY prescription_medicines → medicines', async (db) => {
      const appt = await this.newAppointment(3, 3, 'Demo: consistencia', db);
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
    await tryTx('Registrar una cantidad igual a 0', 'CHECK chk_quantity_positive (quantity > 0)', async (db) => {
      const appt = await this.newAppointment(3, 3, 'Demo: consistencia', db);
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
    await tryTx('Crear una segunda receta para la cita #1', 'UNIQUE prescriptions.appointment_id (1 receta por cita)', (db) =>
      db.query(`INSERT INTO prescriptions (appointment_id, diagnosis, created_by) VALUES (1, 'duplicada', 'demo')`),
    );

    // Reglas de negocio validadas por la aplicación dentro de la transacción
    const businessAttempt = async (attempt: string, rule: string, fn: () => Promise<unknown>) => {
      try {
        await fn();
        attempts.push({ attempt, rule, ok: true, rejectedBy: '-', message: 'Se ejecutó (no debería)' });
      } catch (err) {
        attempts.push({ attempt, rule, ok: false, ...this.describeRejection(err) });
      }
    };
    await businessAttempt('Recetar 9999 unidades de Amoxicilina', 'Regla de negocio: no dispensar más que el stock', async () => {
      const appt = await this.newAppointment(4, 4, 'Demo: consistencia');
      await this.care.registerCare(this.command(appt, [{ medicineId: MED.AMOXICILINA, quantity: 9999 }]), {
        username: 'dra.reyes', channel: 'demo-consistencia',
      });
    });
    await businessAttempt('Atender otra vez la cita #1 (ya completada)', 'Regla de negocio: una cita se atiende una sola vez', () =>
      this.care.registerCare(this.command(1, [{ medicineId: MED.PARACETAMOL, quantity: 1 }]), {
        username: 'dra.reyes', channel: 'demo-consistencia',
      }),
    );

    const after = await this.checker.check();
    return {
      before,
      attempts,
      after,
      consistent: before.valid && after.valid && attempts.every((a) => !a.ok),
      explanation:
        'Cada intento inválido fue rechazado por una restricción de PostgreSQL (CHECK, FOREIGN KEY, UNIQUE) o por una regla de negocio, y su transacción hizo ROLLBACK. La base pasó de un estado válido a un estado válido.',
    };
  }

  // ------------------------------------------------------------------
  // AISLAMIENTO → dos clientes concurrentes sobre el mismo recurso
  // ------------------------------------------------------------------
  async isolation(scenario: 'same-appointment' | 'last-unit', holdMs = 2000) {
    if (scenario === 'same-appointment') {
      const appt = await this.newAppointment(6, 2, 'Demo: aislamiento (misma cita)');
      const before = await this.snapshot(appt, [MED.PARACETAMOL]);
      const outcomes = await Promise.all([
        this.attempt('Cliente A (dra.reyes)', 'dra.reyes', this.command(appt, [{ medicineId: MED.PARACETAMOL, quantity: 2 }], { holdMs })),
        this.attempt('Cliente B (dr.mendez)', 'dr.mendez', this.command(appt, [{ medicineId: MED.PARACETAMOL, quantity: 2 }], { holdMs })),
      ]);
      const after = await this.snapshot(appt, [MED.PARACETAMOL]);
      return {
        scenario,
        resource: `Cita #${appt}`,
        before,
        after,
        outcomes,
        consistent: outcomes.filter((o) => o.ok).length === 1 && after.prescriptionsForAppointment === 1,
        explanation:
          'Ambos clientes intentan atender la MISMA cita al mismo tiempo. El primero obtiene el bloqueo con SELECT ... FOR UPDATE; el segundo queda en espera. Cuando el primero hace COMMIT, el segundo obtiene el bloqueo, relee la fila (READ COMMITTED) y ve el estado "completed", por lo que su regla de negocio lo rechaza y hace ROLLBACK. Resultado: una sola receta y el stock se descuenta una sola vez.',
      };
    }

    // last-unit: queda 1 unidad de insulina y dos médicos la recetan a la vez
    await this.stock.setStock(this.db, MED.INSULINA, 1);
    const apptA = await this.newAppointment(4, 4, 'Demo: aislamiento (última unidad) A');
    const apptB = await this.newAppointment(8, 4, 'Demo: aislamiento (última unidad) B');
    const before = await this.snapshot(apptA, [MED.INSULINA]);
    const outcomes = await Promise.all([
      this.attempt('Cliente A (dra.reyes)', 'dra.reyes', this.command(apptA, [{ medicineId: MED.INSULINA, quantity: 1 }], { holdMs, diagnosis: 'Diabetes tipo 1' })),
      this.attempt('Cliente B (dr.mendez)', 'dr.mendez', this.command(apptB, [{ medicineId: MED.INSULINA, quantity: 1 }], { holdMs, diagnosis: 'Diabetes tipo 1' })),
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
        'Dos citas distintas recetan la ÚLTIMA unidad del mismo medicamento al mismo tiempo. El UPDATE condicionado (stock_quantity >= cantidad) bloquea la fila del medicamento; la segunda transacción espera. Tras el COMMIT de la primera, PostgreSQL re-evalúa la condición con el stock ya en 0, no actualiza ninguna fila y la aplicación lanza "stock insuficiente" → ROLLBACK. El stock nunca queda negativo y solo se dispensa una unidad.',
    };
  }

  // ------------------------------------------------------------------
  // utilidades
  // ------------------------------------------------------------------
  private async attempt(client: string, username: string, cmd: CareCommand): Promise<Outcome> {
    try {
      return await this.timed(client, () => this.care.registerCare(cmd, { username, channel: 'demo-aislamiento' }));
    } catch (e) {
      return e as Outcome;
    }
  }

  /** Ejecuta y devuelve un Outcome (lanza el Outcome si falla). */
  private async timed(client: string, fn: () => Promise<{ prescriptionId: number; trace: TraceStep[] }>): Promise<Outcome> {
    const start = Date.now();
    try {
      const r = await fn();
      return { client, ok: true, durationMs: Date.now() - start, message: `COMMIT: receta #${r.prescriptionId} creada`, prescriptionId: r.prescriptionId, trace: r.trace };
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
      diagnosis: 'Diagnóstico de demostración',
      notes: 'Generado por el escenario de demostración',
      items: items.map((i) => ({ ...i, dosage: '1 tableta', frequencyPerDay: 2, durationDays: 5 })),
      ...extra,
    };
  }

  /** Crea una cita programada en un horario libre (reintenta si el horario está ocupado). */
  private async newAppointment(patientId: number, doctorId: number, reason: string, txDb?: Queryable): Promise<number> {
    const db = txDb ?? this.db;
    for (let i = 0; i < 20; i++) {
      const days = 30 + Math.floor(Math.random() * 600);
      const hour = 7 + Math.floor(Math.random() * 12);
      const minute = Math.random() < 0.5 ? '00' : '30';
      const date = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
      try {
        // Dentro de una transacción se usa SAVEPOINT para poder reintentar si el horario choca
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
    throw new Error('No se encontró un horario libre para la cita de demostración');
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
    if (err instanceof AppError) return { rejectedBy: `Aplicación (${err.code})`, message: err.message };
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
