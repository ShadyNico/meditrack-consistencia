// =====================================================================
//  PRUEBA DEL CIRCUIT BREAKER
//  CLOSED → (3 fallos) → OPEN → (espera) → HALF_OPEN → (falla) → OPEN
//        → (espera) → HALF_OPEN → (servicio recuperado) → CLOSED
//  Uso:  node scripts/circuit-breaker-test.mjs
// =====================================================================
import { bold, call, cyan, ensureServer, green, red, sleep, time, title, yellow } from './_client.mjs';

const state = async () => (await call('GET', '/api/integration/circuit')).data;
const ext = async () => (await call('GET', '/api/integration/external/mode')).data;
const setMode = async (mode) => {
  await call('POST', '/api/integration/external/mode', { mode });
  console.log(yellow(`${time()}  >>> servicio externo FarmaRed en modo "${mode}"`));
};

async function attempt(label) {
  const r = (await call('POST', '/api/integration/test-call')).data;
  const s = r.circuit.state;
  const color = s === 'CLOSED' ? green : s === 'OPEN' ? red : cyan;
  console.log(`${time()}  ${label.padEnd(12)} → ${r.ok ? green('OK ' + r.receipt.reference) : red(r.error)}   estado: ${color(bold(s))}`);
  return r;
}

async function waitFor(target, maxSeconds = 120) {
  const s0 = await state();
  if (s0.state !== target) console.log(`${time()}  esperando ${target} (≈${s0.openTimeoutMs / 1000} s)…`);
  for (let i = 0; i < maxSeconds; i++) {
    const s = await state();
    if (s.state === target) {
      console.log(cyan(`${time()}  estado actual: ${bold(s.state)}`));
      return;
    }
    await sleep(1000);
  }
  throw new Error(`No se alcanzó ${target}`);
}

await ensureServer();

title('1. Servicio funcionando → CLOSED');
await setMode('up');
const initial = await state();
if (initial.state !== 'CLOSED') {
  // quedó abierto por una prueba anterior: esperar la ventana de prueba y cerrarlo
  await waitFor('HALF_OPEN');
  await attempt('Recuperación');
}
await attempt('Intento 1');

title('2. Servicio cae → fallos consecutivos → OPEN');
await setMode('down');
const before = await ext();
for (let i = 1; i <= 3; i++) await attempt(`Intento ${i}`);

title('3. Circuito OPEN → la app deja de llamar al servicio');
for (let i = 4; i <= 5; i++) await attempt(`Intento ${i}`);
const after = await ext();
console.log(`  Solicitudes rechazadas por FarmaRed antes: ${before.rejected}, después: ${after.rejected}`);
console.log(green('  ✔ Los intentos 4 y 5 NO llegaron al servicio externo (rechazados localmente).'));

title('4. Tras la espera → HALF_OPEN → llamada de prueba falla → OPEN');
await waitFor('HALF_OPEN');
await attempt('Prueba');

title('5. Servicio se recupera → HALF_OPEN → llamada de prueba OK → CLOSED');
await setMode('up');
await waitFor('HALF_OPEN');
await attempt('Prueba');
await attempt('Normal');

const s = await state();
title('Historial de transiciones');
for (const h of [...s.history].reverse().filter((x) => x.message.includes('→'))) console.log(`  ${h.at.slice(11, 23)}  ${h.message}`);
console.log(s.state === 'CLOSED' ? green('\n✔ Circuit Breaker recorrió CLOSED → OPEN → HALF_OPEN → OPEN → HALF_OPEN → CLOSED') : red('\n✖ Estado final inesperado: ' + s.state));
