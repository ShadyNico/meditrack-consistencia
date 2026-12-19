// Shared helpers for the console test scripts (Node 18+, native fetch).
export const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';

/**
 * Access tokens per demo user. The API only accepts "Authorization: Bearer <JWT>",
 * so each script signs in through POST /auth/demo/login (requires ALLOW_DEMO_LOGIN=true).
 */
const tokenCache = new Map();

export async function demoLogin(username, ttlSeconds) {
  const res = await fetch(`${BASE_URL}/auth/demo/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, ttlSeconds }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Demo login of "${username}" failed (${res.status}): ${data.error?.message ?? ''}. Is ALLOW_DEMO_LOGIN=true?`);
  return { ...data, cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}

export async function tokenFor(username) {
  if (!tokenCache.has(username)) tokenCache.set(username, (await demoLogin(username)).accessToken);
  return tokenCache.get(username);
}

/**
 * Calls the API. `user` = demo username whose token is sent (default "admin");
 * `null` sends no token; an object { token } sends that exact token.
 */
export async function call(method, path, body, user = 'admin') {
  const headers = { 'Content-Type': 'application/json' };
  if (user && typeof user === 'object') headers.Authorization = `Bearer ${user.token}`;
  else if (user) {
    try {
      headers.Authorization = `Bearer ${await tokenFor(user)}`;
    } catch {
      // unknown user (e.g. "intruso"): no token can be obtained, the request goes unauthenticated
    }
  }
  const res = await fetch(`${BASE_URL}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data, wwwAuthenticate: res.headers.get('www-authenticate') };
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

/** Creates a scheduled appointment in a free slot. */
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
  throw new Error('No free slot found');
}

export async function ensureServer() {
  try {
    await call('GET', '/api/health', undefined, null);
  } catch {
    console.error(red(`Cannot reach ${BASE_URL}. Is "docker compose up" running?`));
    process.exit(1);
  }
}
