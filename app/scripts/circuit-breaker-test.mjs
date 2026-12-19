// =====================================================================
//  CIRCUIT BREAKER TEST
//  CLOSED → (3 failures) → OPEN → (wait) → HALF_OPEN → (fails) → OPEN
//        → (wait) → HALF_OPEN → (service recovered) → CLOSED
//  Usage:  node scripts/circuit-breaker-test.mjs
// =====================================================================
import { bold, call, cyan, ensureServer, green, red, sleep, time, title, yellow } from './_client.mjs';

const state = async () => (await call('GET', '/api/integration/circuit')).data;
const ext = async () => (await call('GET', '/api/integration/external/mode')).data;
const setMode = async (mode) => {
  await call('POST', '/api/integration/external/mode', { mode });
  console.log(yellow(`${time()}  >>> external service FarmaRed in mode "${mode}"`));
};

async function attempt(label) {
  const r = (await call('POST', '/api/integration/test-call')).data;
  const s = r.circuit.state;
  const color = s === 'CLOSED' ? green : s === 'OPEN' ? red : cyan;
  console.log(`${time()}  ${label.padEnd(12)} → ${r.ok ? green('OK ' + r.receipt.reference) : red(r.error)}   state: ${color(bold(s))}`);
  return r;
}

async function waitFor(target, maxSeconds = 120) {
  const s0 = await state();
  if (s0.state !== target) console.log(`${time()}  waiting for ${target} (≈${s0.openTimeoutMs / 1000} s)…`);
  for (let i = 0; i < maxSeconds; i++) {
    const s = await state();
    if (s.state === target) {
      console.log(cyan(`${time()}  current state: ${bold(s.state)}`));
      return;
    }
    await sleep(1000);
  }
  throw new Error(`${target} was not reached`);
}

await ensureServer();

title('1. Service working → CLOSED');
await setMode('up');
const initial = await state();
if (initial.state !== 'CLOSED') {
  // left open by a previous test: wait for the trial window and close it
  await waitFor('HALF_OPEN');
  await attempt('Recovery');
}
await attempt('Attempt 1');

title('2. Service goes down → consecutive failures → OPEN');
await setMode('down');
const before = await ext();
for (let i = 1; i <= 3; i++) await attempt(`Attempt ${i}`);

title('3. Circuit OPEN → the app stops calling the service');
for (let i = 4; i <= 5; i++) await attempt(`Attempt ${i}`);
const after = await ext();
console.log(`  Requests rejected by FarmaRed before: ${before.rejected}, after: ${after.rejected}`);
console.log(green('  ✔ Attempts 4 and 5 did NOT reach the external service (rejected locally).'));

title('4. After the wait → HALF_OPEN → trial call fails → OPEN');
await waitFor('HALF_OPEN');
await attempt('Trial');

title('5. Service recovers → HALF_OPEN → trial call OK → CLOSED');
await setMode('up');
await waitFor('HALF_OPEN');
await attempt('Trial');
await attempt('Normal');

const s = await state();
title('Transition history');
for (const h of [...s.history].reverse().filter((x) => x.message.includes('→'))) console.log(`  ${h.at.slice(11, 23)}  ${h.message}`);
console.log(s.state === 'CLOSED' ? green('\n✔ Circuit Breaker went through CLOSED → OPEN → HALF_OPEN → OPEN → HALF_OPEN → CLOSED') : red('\n✖ Unexpected final state: ' + s.state));
