// =====================================================================
//  ACID + Proxy + Observer + Adapter test suite (console)
//  Usage:  node scripts/acid-test.mjs
// =====================================================================
import { bold, call, ensureServer, green, printTrace, red, title } from './_client.mjs';

const results = [];
const check = (name, ok) => {
  results.push({ name, ok });
  console.log(ok ? green(`  ✔ ${name}`) : red(`  ✖ ${name}`));
};

await ensureServer();
await call('POST', '/api/integration/external/mode', { mode: 'up' });

title('NORMAL OPERATION → COMMIT');
const normal = (await call('POST', '/api/demo/normal')).data;
printTrace(normal.result.trace);
console.log('  Before:', JSON.stringify(normal.before));
console.log('  After :', JSON.stringify(normal.after));
check('Successful COMMIT', normal.result.trace.some((s) => s.step.startsWith('COMMIT')));

title('PROXY → intercepts the operation');
console.log('  Proxy:', JSON.stringify(normal.result.proxy));
check('The Proxy recorded user, role, time and duration', !!normal.result.proxy?.user);
const denied = await call('POST', '/api/care', { appointmentId: 3, diagnosis: 'x', items: [{ medicineId: 1, quantity: 1, dosage: 'x', frequencyPerDay: 1, durationDays: 1 }] }, 'recepcion');
console.log(`  recepcion → HTTP ${denied.status} ${denied.data.error?.code}: ${denied.data.error?.message}`);
check('The RECEPCIONISTA role is blocked (403)', denied.status === 403);
const anon = await call('POST', '/api/care', { appointmentId: 3, diagnosis: 'x', items: [{ medicineId: 1, quantity: 1, dosage: 'x', frequencyPerDay: 1, durationDays: 1 }] }, 'intruso');
console.log(`  intruso   → HTTP ${anon.status} ${anon.data.error?.code}`);
check('An unregistered user is blocked (401)', anon.status === 401);

title('OBSERVER → at least two observers react');
for (const r of normal.result.reactions) console.log(`  ${r.ok ? green('✔') : red('✖')} ${r.observer}: ${r.message}`);
check('At least 2 observers reacted', normal.result.reactions.filter((r) => r.ok).length >= 2);

title('ADAPTER → integrates the different FarmaRed interface');
const adapter = normal.result.reactions.find((r) => r.observer === 'PharmacyDispatchObserver');
console.log(`  ${adapter?.message}`);
check('FarmaRed accepted the prescription through the Adapter', !!adapter?.ok);

title('ATOMICITY → simulated error → ROLLBACK');
const atom = (await call('POST', '/api/demo/atomicity')).data;
printTrace(atom.outcome.trace);
console.log('  Before:', JSON.stringify(atom.before));
console.log('  After :', JSON.stringify(atom.after));
check('ROLLBACK without partial data', atom.atomicityHeld);

title('CONSISTENCY → rules preserved');
const cons = (await call('POST', '/api/demo/consistency')).data;
for (const a of cons.attempts) console.log(`  ${a.ok ? red('NOT REJECTED') : green('rejected')}  ${a.attempt}  ← ${a.rejectedBy}`);
console.log(`  Invariants before: ${cons.before.valid ? 'valid' : 'INVALID'} | after: ${cons.after.valid ? 'valid' : 'INVALID'}`);
check('Valid state → transactions → valid state', cons.consistent);

title('ISOLATION → two concurrent clients');
for (const scenario of ['same-appointment', 'last-unit']) {
  const iso = (await call('POST', '/api/demo/isolation', { scenario, holdMs: 1500 })).data;
  for (const o of iso.outcomes) console.log(`  [${scenario}] ${o.client}: ${o.ok ? green(o.message) : red(o.message)} (${o.durationMs} ms)`);
  check(`Consistent result (${iso.resource})`, iso.consistent);
}

title('SUMMARY');
const failed = results.filter((r) => !r.ok);
console.log(bold(`  ${results.length - failed.length}/${results.length} checks passed`));
process.exit(failed.length ? 1 : 0);
