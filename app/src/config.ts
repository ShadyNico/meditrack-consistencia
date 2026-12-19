// Configuration read from environment variables.
// The PostgreSQL connection uses the standard libpq variables that
// the "pg" driver reads automatically: PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE.

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  const value = raw === undefined || raw === '' ? fallback : Number(raw);
  if (!Number.isFinite(value)) throw new Error(`Invalid environment variable ${name}: ${raw}`);
  return value;
}

export const config = {
  port: num('PORT', 3000),
  pharmacy: {
    provider: (process.env.PHARMACY_PROVIDER ?? 'farmared') as 'farmared' | 'local',
    baseUrl: process.env.EXTERNAL_SERVICE_URL ?? 'http://localhost:4000',
    timeoutMs: num('EXTERNAL_TIMEOUT_MS', 2000),
  },
  circuitBreaker: {
    failureThreshold: num('CB_FAILURE_THRESHOLD', 3),
    openTimeoutMs: num('CB_OPEN_TIMEOUT_MS', 15000),
  },
  activityLogPath: process.env.ACTIVITY_LOG_PATH ?? 'logs/activity.log',
  auth: buildAuthConfig(),
};

// ---------------------------------------------------------------------------
// Authentication configuration (Google, GitHub, Auth0 and locally issued JWTs).
// Every secret comes from environment variables; nothing sensitive is hardcoded.
// ---------------------------------------------------------------------------

function str(name: string, fallback = ''): string {
  return (process.env[name] ?? fallback).trim();
}

function bool(name: string, fallback: boolean): boolean {
  const raw = str(name);
  return raw === '' ? fallback : ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase());
}

function list(name: string): string[] {
  return str(name)
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
}

function requiredSecret(name: string, minLength: number): string {
  const value = str(name);
  if (value.length < minLength) {
    throw new Error(`Environment variable ${name} must be set to a random value of at least ${minLength} characters`);
  }
  return value;
}

function buildAuthConfig() {
  const baseUrl = str('APP_BASE_URL', `http://localhost:${num('APP_PORT', 3000)}`).replace(/\/$/, '');
  const auth0Domain = str('AUTH0_DOMAIN').replace(/^https?:\/\//, '').replace(/\/$/, '');
  return {
    /** Public URL of the app; used to build the OAuth redirect (callback) URIs. */
    baseUrl,
    session: {
      secret: requiredSecret('SESSION_SECRET', 32),
      cookieName: 'meditrack.sid',
      /** true when the app is served over HTTPS (the cookie is then sent only over TLS). */
      secureCookie: bool('COOKIE_SECURE', baseUrl.startsWith('https://')),
      maxAgeMs: num('SESSION_MAX_AGE_MINUTES', 120) * 60_000,
    },
    jwt: {
      secret: requiredSecret('JWT_SECRET', 32),
      issuer: str('JWT_ISSUER', baseUrl),
      audience: str('JWT_AUDIENCE', 'meditrack-api'),
      ttlSeconds: num('JWT_TTL_SECONDS', 900),
      clockToleranceSeconds: num('JWT_CLOCK_TOLERANCE_SECONDS', 5),
    },
    google: {
      clientId: str('GOOGLE_CLIENT_ID'),
      clientSecret: str('GOOGLE_CLIENT_SECRET'),
    },
    github: {
      clientId: str('GITHUB_CLIENT_ID'),
      clientSecret: str('GITHUB_CLIENT_SECRET'),
    },
    auth0: {
      domain: auth0Domain,
      clientId: str('AUTH0_CLIENT_ID'),
      clientSecret: str('AUTH0_CLIENT_SECRET'),
      /** Identifier of the API registered in Auth0 (the "aud" of its access tokens). */
      audience: str('AUTH0_AUDIENCE'),
    },
    /** Role assigned on first login to federated users whose e-mail is listed. Everyone else starts as GUEST. */
    bootstrapRoles: {
      admin: list('ADMIN_EMAILS'),
      doctor: list('DOCTOR_EMAILS'),
      receptionist: list('RECEPTIONIST_EMAILS'),
    },
    /** Password-less login for the seeded demo users. Development and grading only: disable in production. */
    allowDemoLogin: bool('ALLOW_DEMO_LOGIN', false),
  };
}

export type AuthConfig = ReturnType<typeof buildAuthConfig>;
