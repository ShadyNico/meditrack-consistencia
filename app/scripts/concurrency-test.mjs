// =====================================================================
//  PRUEBA DE CONCURRENCIA (Aislamiento) con DOS CLIENTES HTTP reales.
//  Uso:  node scripts/concurrency-test.mjs           (desde app/)
//        docker compose exec app node scripts/concurrency-test.mjs
// =====================================================================
import { bold, call, createAppointment, ensureServer, green, printTrace, red, time, title, yellow } from './_client.mjs';

const HOLD_MS = Number(process.env.HOLD_MS ?? 2000);

async function client(name, user, body) {
  const start = Date.now();
  console.log(`${time()}  ${name} (${user}) envía la solicitud…`);
  const r = await call('POST', '/api/care', body, user);
  const ms = Date.now() - start;
  const msg = r.ok ? green(`COMMIT → receta #${r.data.prescriptionId}`) : red(`ROLLBACK → ${r.data.error?.code}: ${r.data.error?.message}`);
  console.log(`${time()}  ${name} terminó en ${ms} ms: ${msg}`);
  return { name, user, ok: r.ok, ms, data: r.data };
}

const item = (medicineId, quantity) => ({ medicineId, quantity, dosage: '1 dosis', frequencyPerDay: 1, durationDays: 1 });

async function scenarioSameAppointment() {
  title('ESCENARIO 1: dos médicos intentan atender LA MISMA cita al mismo tiempo');
  const appt = await createAppointment(6, 2, 'Prueba concurrente (misma cita)');
  console.log(`Cita creada: #${appt}. Ambos clientes retienen los bloqueos ${HOLD_MS} ms.\n`);

  const body = { appointmentId: appt, diagnosis: 'Prueba concurrente', items: [item(1, 2)], holdMs: HOLD_MS };
  const results = await Promise.all([client('Cliente A', 'dra.reyes', body), client('Cliente B', 'dr.mendez', body)]);

  for (const r of results) {
    console.log(bold(`\n  Traza ${r.name}:`));
    printTrace(r.data.trace);
  }
  const rx = (await call('GET', '/api/prescriptions')).data.filter((p) => p.appointmentId === appt);
  const winners = results.filter((r) => r.ok).length;
  console.log(`\n  Recetas creadas para la cita #${appt}: ${rx.length}`);
  console.log(winners === 1 && rx.length === 1 ? green('  ✔ RESULTADO CONSISTENTE: solo un cliente atendió la cita.') : red('  ✖ RESULTADO INCONSISTENTE'));
  return winners === 1 && rx.length === 1;
}

async function scenarioLastUnit() {
  title('ESCENARIO 2: dos médicos recetan la ÚLTIMA unidad de insulina al mismo tiempo');
  await call('PUT', '/api/medicines/7/stock', { stock: 1 });
  const a = await createAppointment(4, 4, 'Prueba concurrente (última unidad) A');
  const b = await createAppointment(8, 4, 'Prueba concurrente (última unidad) B');
  console.log(`Stock de "Insulina glargina 100 UI" = 1. Citas #${a} y #${b}.\n`);

  const results = await Promise.all([
    client('Cliente A', 'dra.reyes', { appointmentId: a, diagnosis: 'Diabetes tipo 1', items: [item(7, 1)], holdMs: HOLD_MS }),
    client('Cliente B', 'dr.mendez', { appointmentId: b, diagnosis: 'Diabetes tipo 1', items: [item(7, 1)], holdMs: HOLD_MS }),
  ]);
  for (const r of results) {
    console.log(bold(`\n  Traza ${r.name}:`));
    printTrace(r.data.trace);
  }
  const insulin = (await call('GET', '/api/medicines')).data.find((m) => m.medicineId === 7);
  const winners = results.filter((r) => r.ok).length;
  console.log(`\n  Stock final de insulina: ${insulin.stockQuantity} | clientes con éxito: ${winners}`);
  const ok = winners === 1 && insulin.stockQuantity === 0;
  console.log(ok ? green('  ✔ RESULTADO CONSISTENTE: se dispensó una sola unidad y el stock no quedó negativo.') : red('  ✖ RESULTADO INCONSISTENTE'));
  return ok;
}

await ensureServer();
const r1 = await scenarioSameAppointment();
const r2 = await scenarioLastUnit();
title('RESUMEN');
console.log(`  Misma cita ............ ${r1 ? green('OK') : red('FALLÓ')}`);
console.log(`  Última unidad ......... ${r2 ? green('OK') : red('FALLÓ')}`);
console.log(yellow('\n  Control: SELECT ... FOR UPDATE sobre la cita + UPDATE condicionado (stock >= cantidad)'));
console.log(yellow('  sobre el medicamento, dentro de transacciones READ COMMITTED de PostgreSQL.'));
process.exit(r1 && r2 ? 0 : 1);
