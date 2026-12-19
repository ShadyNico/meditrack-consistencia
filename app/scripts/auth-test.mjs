// Security tests of the token-protected API (Part 5 of the assignment).
//
//   node scripts/auth-test.mjs
//   $env:AUTH0_TOKEN="<access token>"; node scripts/auth-test.mjs   # also test an Auth0 token
//
// Requires the app running with ALLOW_DEMO_LOGIN=true (demo users obtain local JWTs).
import { createHmac } from 'node:crypto';
import { BASE_URL, bold, call, demoLogin, ensureServer, green, red, sleep, title, yellow } from './_client.mjs';

await ensureServer();
const results = [];

function record(scenario, request, r, expected) {
  const ok = r.status === expected;
  results.push({ scenario, request, expected, got: r.status, ok });
  console.log(`  ${ok ? green('✔') : red('✖')} ${scenario}`);
  console.log(`      ${request} → HTTP ${bold(String(r.status))} (expected ${expected}) ${r.data?.error ? `${r.data.error.code}: ${r.data.error.message}` : ''}`);
  if (r.wwwAuthenticate) console.log(`      WWW-Authenticate: ${r.wwwAuthenticate}`);
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const parse = (t) => t.split('.').slice(0, 2).map((p) => JSON.parse(Buffer.from(p, 'base64url')));

// ----------------------------------------------------------------------------
title('1. Request without authentication');
record('No Authorization header', 'GET /api/patients', await call('GET', '/api/patients', undefined, null), 401);
record('Wrong scheme (Basic instead of Bearer)', 'GET /api/patients', await fetchRaw('/api/patients', 'Basic YWRtaW46YWRtaW4='), 401);

// ----------------------------------------------------------------------------
title('2. Request with a valid access token');
const doctor = await demoLogin('dra.reyes');
const [header, payload] = parse(doctor.accessToken);
console.log('  Header :', JSON.stringify(header));
console.log('  Payload:', JSON.stringify({ ...payload, permissions: payload.permissions }));
console.log(`  iat=${new Date(payload.iat * 1000).toISOString()}  exp=${new Date(payload.exp * 1000).toISOString()}  (${payload.exp - payload.iat}s)`);
record('Valid local JWT (DOCTOR) reads patients', 'GET /api/patients', await call('GET', '/api/patients', undefined, { token: doctor.accessToken }), 200);
record('Valid local JWT reads its own profile', 'GET /api/profile', await call('GET', '/api/profile', undefined, { token: doctor.accessToken }), 200);

// ----------------------------------------------------------------------------
title('3. Request with an invalid token');
const [h, p, s] = doctor.accessToken.split('.');
const escalated = { ...payload, role: 'ADMIN', permissions: ['manage:users'] };
const tampered = `${h}.${b64(escalated)}.${s}`; // payload changed, original signature kept
record('Tampered payload (role DOCTOR → ADMIN)', 'GET /api/admin/users', await call('GET', '/api/admin/users', undefined, { token: tampered }), 401);

const algNone = `${b64({ alg: 'none', typ: 'JWT' })}.${b64(escalated)}.`;
record('"alg":"none" token without signature', 'GET /api/patients', await call('GET', '/api/patients', undefined, { token: algNone }), 401);

const forgedSig = createHmac('sha256', 'attacker-guessed-secret-attacker-guessed').update(`${h}.${b64(escalated)}`).digest('base64url');
record('Token signed with another key', 'GET /api/patients', await call('GET', '/api/patients', undefined, { token: `${h}.${b64(escalated)}.${forgedSig}` }), 401);

record('Garbage token', 'GET /api/patients', await call('GET', '/api/patients', undefined, { token: 'abc.def.ghi' }), 401);

const otherIssuer = `${h}.${b64({ ...payload, iss: 'https://evil.example.com' })}.${s}`;
record('Unknown issuer ("iss")', 'GET /api/patients', await call('GET', '/api/patients', undefined, { token: otherIssuer }), 401);

// ----------------------------------------------------------------------------
title('4. Request with an expired token');
const shortLived = await demoLogin('dra.reyes', 2);
const tolerance = Number(process.env.JWT_CLOCK_TOLERANCE_SECONDS ?? 5);
record('Short-lived token before expiring', 'GET /api/patients', await call('GET', '/api/patients', undefined, { token: shortLived.accessToken }), 200);
console.log(yellow(`  waiting ${2 + tolerance + 1}s (ttl 2s + clock tolerance ${tolerance}s)…`));
await sleep((2 + tolerance + 1) * 1000);
record('Same token after "exp"', 'GET /api/patients', await call('GET', '/api/patients', undefined, { token: shortLived.accessToken }), 401);

// ----------------------------------------------------------------------------
title('5. Authenticated request without sufficient permissions');
const care = { appointmentId: 3, diagnosis: 'x', items: [{ medicineId: 1, quantity: 1, dosage: 'x', frequencyPerDay: 1, durationDays: 1 }] };
record('RECEPCIONISTA registers care (needs write:care)', 'POST /api/care', await call('POST', '/api/care', care, 'recepcion'), 403);
record('RECEPCIONISTA reads audit_log (needs read:audit)', 'GET /api/audit', await call('GET', '/api/audit', undefined, 'recepcion'), 403);
record('DOCTOR manages users (needs manage:users)', 'GET /api/admin/users', await call('GET', '/api/admin/users', undefined, { token: doctor.accessToken }), 403);
record('ADMIN manages users', 'GET /api/admin/users', await call('GET', '/api/admin/users', undefined, 'admin'), 200);
record('ADMIN reads audit_log', 'GET /api/audit', await call('GET', '/api/audit?limit=5', undefined, 'admin'), 200);

// ----------------------------------------------------------------------------
title('6. Logout and subsequent access attempt');
const session = await demoLogin('dr.mendez');
record('Token works before logout', 'GET /api/profile', await call('GET', '/api/profile', undefined, { token: session.accessToken }), 200);
const logout = await fetch(`${BASE_URL}/auth/logout`, { method: 'POST', headers: { Cookie: session.cookie } });
console.log('  POST /auth/logout →', logout.status, JSON.stringify(await logout.json()));
record('Same (unexpired) token after logout', 'GET /api/profile', await call('GET', '/api/profile', undefined, { token: session.accessToken }), 401);
const refresh = await fetch(`${BASE_URL}/auth/token`, { method: 'POST', headers: { Cookie: session.cookie } });
record('New token with the old session cookie', 'POST /auth/token', { status: refresh.status, data: await refresh.json() }, 401);

// ----------------------------------------------------------------------------
title('7. Decoding is not verifying (POST /auth/jwt/inspect)');
for (const [label, token] of [['valid', doctor.accessToken], ['tampered', tampered]]) {
  const r = await fetch(`${BASE_URL}/auth/jwt/inspect`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
  const d = await r.json();
  console.log(`  ${label.padEnd(8)} decoded role=${d.payload.role}  →  verification: ${JSON.stringify(d.verification)}`);
}

// ----------------------------------------------------------------------------
if (process.env.AUTH0_TOKEN) {
  title('8. Auth0 access token (RS256, verified with the Auth0 JWKS)');
  const t = process.env.AUTH0_TOKEN;
  const [ah, ap] = parse(t);
  console.log('  Header :', JSON.stringify(ah));
  console.log('  Payload:', JSON.stringify(ap));
  record('Valid Auth0 token', 'GET /api/profile', await call('GET', '/api/profile', undefined, { token: t }), 200);
  const [x, y, z] = t.split('.');
  record('Tampered Auth0 token', 'GET /api/profile', await call('GET', '/api/profile', undefined, { token: `${x}.${b64({ ...JSON.parse(Buffer.from(y, 'base64url')), permissions: ['manage:users'] })}.${z}` }), 401);
  const perms = ap.permissions ?? [];
  record(`Auth0 token on /api/admin/users (has manage:users: ${perms.includes('manage:users')})`, 'GET /api/admin/users', await call('GET', '/api/admin/users', undefined, { token: t }), perms.includes('manage:users') ? 200 : 403);
}

// ----------------------------------------------------------------------------
title('Summary');
console.table(results.map(({ scenario, request, expected, got, ok }) => ({ scenario, request, expected, got, result: ok ? 'PASS' : 'FAIL' })));
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? red(`${failed} scenario(s) failed`) : green(`All ${results.length} scenarios behaved as expected`));
process.exit(failed ? 1 : 0);

async function fetchRaw(path, authorization) {
  const res = await fetch(`${BASE_URL}${path}`, { headers: { Authorization: authorization } });
  return { status: res.status, data: await res.json().catch(() => ({})), wwwAuthenticate: res.headers.get('www-authenticate') };
}
