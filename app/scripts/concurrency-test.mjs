// =====================================================================
//  CONCURRENCY TEST (Isolation) with TWO real HTTP CLIENTS.
//  Usage:  node scripts/concurrency-test.mjs           (from app/)
//        docker compose exec app node scripts/concurrency-test.mjs
// =====================================================================
import { bold, call, createAppointment, ensureServer, green, printTrace, red, time, title, yellow } from './_client.mjs';

const HOLD_MS = Number(process.env.HOLD_MS ?? 2000);

async function client(name, user, body) {
  const start = Date.now();
  console.log(`${time()}  ${name} (${user}) sends the request…`);
  const r = await call('POST', '/api/care', body, user);
  const ms = Date.now() - start;
  const msg = r.ok ? green(`COMMIT → prescription #${r.data.prescriptionId}`) : red(`ROLLBACK → ${r.data.error?.code}: ${r.data.error?.message}`);
  console.log(`${time()}  ${name} finished in ${ms} ms: ${msg}`);
  return { name, user, ok: r.ok, ms, data: r.data };
}

const item = (medicineId, quantity) => ({ medicineId, quantity, dosage: '1 dose', frequencyPerDay: 1, durationDays: 1 });

async function scenarioSameAppointment() {
  title('SCENARIO 1: two doctors try to attend THE SAME appointment at the same time');
  const appt = await createAppointment(6, 2, 'Concurrency test (same appointment)');
  console.log(`Appointment created: #${appt}. Both clients hold the locks for ${HOLD_MS} ms.\n`);

  const body = { appointmentId: appt, diagnosis: 'Concurrency test', items: [item(1, 2)], holdMs: HOLD_MS };
  const results = await Promise.all([client('Client A', 'dra.reyes', body), client('Client B', 'dr.mendez', body)]);

  for (const r of results) {
    console.log(bold(`\n  Trace ${r.name}:`));
    printTrace(r.data.trace);
  }
  const rx = (await call('GET', '/api/prescriptions')).data.filter((p) => p.appointmentId === appt);
  const winners = results.filter((r) => r.ok).length;
  console.log(`\n  Prescriptions created for appointment #${appt}: ${rx.length}`);
  console.log(winners === 1 && rx.length === 1 ? green('  ✔ CONSISTENT RESULT: only one client attended the appointment.') : red('  ✖ INCONSISTENT RESULT'));
  return winners === 1 && rx.length === 1;
}

async function scenarioLastUnit() {
  title('SCENARIO 2: two doctors prescribe the LAST unit of insulin at the same time');
  await call('PUT', '/api/medicines/7/stock', { stock: 1 });
  const a = await createAppointment(4, 4, 'Concurrency test (last unit) A');
  const b = await createAppointment(8, 4, 'Concurrency test (last unit) B');
  console.log(`Stock of "Insulina glargina 100 UI" = 1. Appointments #${a} and #${b}.\n`);

  const results = await Promise.all([
    client('Client A', 'dra.reyes', { appointmentId: a, diagnosis: 'Type 1 diabetes', items: [item(7, 1)], holdMs: HOLD_MS }),
    client('Client B', 'dr.mendez', { appointmentId: b, diagnosis: 'Type 1 diabetes', items: [item(7, 1)], holdMs: HOLD_MS }),
  ]);
  for (const r of results) {
    console.log(bold(`\n  Trace ${r.name}:`));
    printTrace(r.data.trace);
  }
  const insulin = (await call('GET', '/api/medicines')).data.find((m) => m.medicineId === 7);
  const winners = results.filter((r) => r.ok).length;
  console.log(`\n  Final insulin stock: ${insulin.stockQuantity} | successful clients: ${winners}`);
  const ok = winners === 1 && insulin.stockQuantity === 0;
  console.log(ok ? green('  ✔ CONSISTENT RESULT: a single unit was dispensed and the stock did not become negative.') : red('  ✖ INCONSISTENT RESULT'));
  return ok;
}

await ensureServer();
const r1 = await scenarioSameAppointment();
const r2 = await scenarioLastUnit();
title('SUMMARY');
console.log(`  Same appointment ...... ${r1 ? green('OK') : red('FAILED')}`);
console.log(`  Last unit ............. ${r2 ? green('OK') : red('FAILED')}`);
console.log(yellow('\n  Control: SELECT ... FOR UPDATE on the appointment + conditional UPDATE (stock >= quantity)'));
console.log(yellow('  on the medicine, inside PostgreSQL READ COMMITTED transactions.'));
process.exit(r1 && r2 ? 0 : 1);
