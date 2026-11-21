// Utilidades compartidas por los scripts de prueba (Node 18+, usa fetch nativo).
export const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';

export async function call(method, path, body, user) {
  const headers = { 'Content-Type': 'application/json' };
  if (user) headers['X-User'] = user;
  const res = await fetch(`${BASE_URL}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const time = () => new Date().toISOString().slice(11, 23);

const color = (c) => (s) => (process.stdout.isTTY ? `\x1b[${c}m${s}\x1b[0m` : s);
export const green = color(32);
export const red = color(31);
export const yellow = color(33);
export const cyan = color(36);
export const bold = color(1);

export function title(text) {
  console.log('\n' + bold(cyan('═'.repeat(78))));
  console.log(bold(cyan(` ${text}`)));
  console.log(bold(cyan('═'.repeat(78))));
}

export function printTrace(trace = [], indent = '    ') {
  for (const s of trace) {
    const line = `${indent}${s.at.slice(11, 23)} [${s.tx}] ${s.step}`;
    console.log(s.step.startsWith('COMMIT') ? green(line) : s.step.startsWith('ROLLBACK') ? red(line) : line);
  }
}

/** Crea una cita programada en un horario libre. */
export async function createAppointment(patientId, doctorId, reason) {
  for (let i = 0; i < 20; i++) {
    const days = 700 + Math.floor(Math.random() * 600);
    const date = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    const hh = String(7 + Math.floor(Math.random() * 12)).padStart(2, '0');
    const mm = Math.random() < 0.5 ? '00' : '30';
    const r = await call('POST', '/api/appointments', { patientId, doctorId, appointmentDate: date, appointmentTime: `${hh}:${mm}`, reason });
    if (r.ok) return r.data.appointmentId;
    if (r.status !== 409) throw new Error(JSON.stringify(r.data));
  }
  throw new Error('No se encontró horario libre');
}

export async function ensureServer() {
  try {
    await call('GET', '/api/health');
  } catch {
    console.error(red(`No se pudo conectar con ${BASE_URL}. ¿Está corriendo "docker compose up"?`));
    process.exit(1);
  }
}
