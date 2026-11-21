// =====================================================================
//  BATERÍA ACID + Proxy + Observer + Adapter (por consola)
//  Uso:  node scripts/acid-test.mjs
// =====================================================================
import { bold, call, ensureServer, green, printTrace, red, title } from './_client.mjs';

const results = [];
const check = (name, ok) => {
  results.push({ name, ok });
  console.log(ok ? green(`  ✔ ${name}`) : red(`  ✖ ${name}`));
};

await ensureServer();
await call('POST', '/api/integration/external/mode', { mode: 'up' });

title('OPERACIÓN NORMAL → COMMIT');
const normal = (await call('POST', '/api/demo/normal')).data;
printTrace(normal.result.trace);
console.log('  Antes :', JSON.stringify(normal.before));
console.log('  Después:', JSON.stringify(normal.after));
check('COMMIT exitoso', normal.result.trace.some((s) => s.step.startsWith('COMMIT')));

title('PROXY → intercepta la operación');
console.log('  Proxy:', JSON.stringify(normal.result.proxy));
check('El Proxy registró usuario, rol, hora y duración', !!normal.result.proxy?.user);
const denied = await call('POST', '/api/care', { appointmentId: 3, diagnosis: 'x', items: [{ medicineId: 1, quantity: 1, dosage: 'x', frequencyPerDay: 1, durationDays: 1 }] }, 'recepcion');
console.log(`  recepcion → HTTP ${denied.status} ${denied.data.error?.code}: ${denied.data.error?.message}`);
check('El Proxy bloquea al rol RECEPCIONISTA (403)', denied.status === 403);
const anon = await call('POST', '/api/care', { appointmentId: 3, diagnosis: 'x', items: [{ medicineId: 1, quantity: 1, dosage: 'x', frequencyPerDay: 1, durationDays: 1 }] }, 'intruso');
console.log(`  intruso   → HTTP ${anon.status} ${anon.data.error?.code}`);
check('El Proxy bloquea a un usuario no registrado (401)', anon.status === 401);

title('OBSERVER → mínimo dos observadores reaccionan');
for (const r of normal.result.reactions) console.log(`  ${r.ok ? green('✔') : red('✖')} ${r.observer}: ${r.message}`);
check('Al menos 2 observadores reaccionaron', normal.result.reactions.filter((r) => r.ok).length >= 2);

title('ADAPTER → integra la interfaz distinta de FarmaRed');
const adapter = normal.result.reactions.find((r) => r.observer === 'PharmacyDispatchObserver');
console.log(`  ${adapter?.message}`);
check('La receta fue aceptada por FarmaRed vía Adapter', !!adapter?.ok);

title('ATOMICIDAD → error simulado → ROLLBACK');
const atom = (await call('POST', '/api/demo/atomicity')).data;
printTrace(atom.outcome.trace);
console.log('  Antes :', JSON.stringify(atom.before));
console.log('  Después:', JSON.stringify(atom.after));
check('ROLLBACK sin datos parciales', atom.atomicityHeld);

title('CONSISTENCIA → reglas preservadas');
const cons = (await call('POST', '/api/demo/consistency')).data;
for (const a of cons.attempts) console.log(`  ${a.ok ? red('NO RECHAZADO') : green('rechazado')}  ${a.attempt}  ← ${a.rejectedBy}`);
console.log(`  Invariantes antes: ${cons.before.valid ? 'válidas' : 'INVÁLIDAS'} | después: ${cons.after.valid ? 'válidas' : 'INVÁLIDAS'}`);
check('Estado válido → transacciones → estado válido', cons.consistent);

title('AISLAMIENTO → dos clientes concurrentes');
for (const scenario of ['same-appointment', 'last-unit']) {
  const iso = (await call('POST', '/api/demo/isolation', { scenario, holdMs: 1500 })).data;
  for (const o of iso.outcomes) console.log(`  [${scenario}] ${o.client}: ${o.ok ? green(o.message) : red(o.message)} (${o.durationMs} ms)`);
  check(`Resultado consistente (${iso.resource})`, iso.consistent);
}

title('RESUMEN');
const failed = results.filter((r) => !r.ok);
console.log(bold(`  ${results.length - failed.length}/${results.length} comprobaciones superadas`));
process.exit(failed.length ? 1 : 0);
