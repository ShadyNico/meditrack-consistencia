# MediTrack — Token-Based Authentication (OAuth 2.0, OpenID Connect, JWT, Auth0)

**Assignment:** Analysis of Authentication Using Tokens
**Student:** Shadya Nicole Reyes Zambrano

This section documents the authentication and authorization layer added to the existing MediTrack application (patients CRUD, appointments, transactional "care and prescription" operation, ACID demos, Proxy / Observer / Adapter / Circuit Breaker). All previous features are preserved; the REST API is now protected by bearer tokens. The documentation of the existing application follows after this section.

## A. Authentication architecture

```
Browser ──(1) GET /auth/{google|github|auth0}/login ──▶ MediTrack ──302──▶ Identity provider
        ◀───────────── (2) 302 /auth/{p}/callback?code&state ───────────────┘
MediTrack ──(3) code + PKCE verifier + client secret (back channel) ──▶ token endpoint
          ◀── access token (+ ID token for Google/Auth0) ──
          (4) Google/Auth0: verify ID token (JWKS, RS256, iss, aud, exp, nonce) + UserInfo
              GitHub: GET api.github.com/user and /user/emails with the access token
          (5) upsert federated_users (role), regenerate session (PostgreSQL store), HttpOnly cookie
Browser ──(6) POST /auth/token (cookie) ──▶ local JWT, HS256, 15 min, kept in memory
Browser/Postman ──(7) Authorization: Bearer <JWT> ──▶ /api/*  authenticate() → requirePermission()
```

* **Sessions** (browser ↔ `/auth/*`): `express-session` + `connect-pg-simple` (table `user_sessions`), cookie `meditrack.sid` with `HttpOnly`, `SameSite=Lax`, `Secure` when served over HTTPS, `Path=/auth`. The session id is regenerated after login (session fixation).
* **API** (`/api/*`): stateless, accepts only `Authorization: Bearer <JWT>` (cookies are ignored, so the API is not exposed to CSRF). Two token types are accepted and routed by the `iss` claim:
  * **Local JWT** — signed by MediTrack with HS256 (`JWT_SECRET`): `sub`, `iss`, `aud`, `iat`, `nbf`, `exp`, `jti`, `sid`, `role`, `permissions`, `name`, `email`, `idp`.
  * **Auth0 access token** — signed by Auth0 with RS256; verified with the public keys at `https://<AUTH0_DOMAIN>/.well-known/jwks.json`, `aud = AUTH0_AUDIENCE`. Authorization uses its `permissions` claim (Auth0 RBAC) or `scope`.
* **Authorization**: permissions in Auth0 format, checked on the backend for every route; the care operation is checked again inside `ClinicalCareServiceProxy` (defense in depth).

| Role | Permissions |
|---|---|
| ADMIN | `read:records` `write:records` `write:care` `read:audit` `run:demos` `manage:users` |
| DOCTOR | `read:records` `write:records` `write:care` |
| RECEPCIONISTA | `read:records` `write:records` |
| GUEST (new federated users) | — |

New Google/GitHub/Auth0 users start as **GUEST** (least privilege) unless their verified e-mail is listed in `ADMIN_EMAILS`, `DOCTOR_EMAILS` or `RECEPTIONIST_EMAILS`; an ADMIN can change roles in the **Security & Tokens** tab.

* **Logout**: the login-session id (`sid`) is inserted in `revoked_login_sessions`, so every local JWT of that session is rejected even before `exp`; the Google access token is revoked at Google's revocation endpoint, the GitHub grant via `DELETE /applications/{client_id}/token`; the server session is destroyed and the cookie cleared; the SHA-256 fingerprint of an Auth0 access token is added to the same deny-list; for Auth0 the browser is redirected to `/v2/logout` to end the IdP session.

## B. Files

| File | Responsibility |
|---|---|
| `app/src/config.ts` (`buildAuthConfig`) | Reads every credential from environment variables; fails at startup if `SESSION_SECRET`/`JWT_SECRET` are missing or shorter than 32 characters |
| `app/src/auth/providers/IdentityProvider.ts` | Common provider contract (Strategy) |
| `app/src/auth/providers/OidcProvider.ts` | OpenID Connect RP for **Google** and **Auth0**: discovery, Authorization Code + PKCE, state, nonce, ID token validation, UserInfo, revocation, logout URL |
| `app/src/auth/providers/GitHubProvider.ts` | **GitHub** OAuth 2.0: authorization, code exchange, access token, `/user`, `/user/emails`, revocation |
| `app/src/auth/providers/oauthUtils.ts` | state / nonce / PKCE generation, token endpoint call, token masking |
| `app/src/auth/LocalTokenService.ts` | Issues and verifies local JWTs (HS256), maps jose errors to explanations |
| `app/src/auth/Auth0TokenVerifier.ts` | Verifies Auth0 access tokens with the remote JWKS (RS256) |
| `app/src/auth/permissions.ts` | Roles → permissions |
| `app/src/auth/AuthService.ts` | Just-in-time provisioning of federated users, demo login, logout revocation |
| `app/src/auth/authContainer.ts` | Composition root of the auth module (enables only configured providers) |
| `app/src/http/authRoutes.ts` | `/auth/*` endpoints (login, callbacks, token, me, Auth0 token, JWT inspector, logout) |
| `app/src/http/authMiddleware.ts` | `authenticate()` (401 + `WWW-Authenticate`) and `requirePermission()` (403) |
| `app/src/server.ts` | Session middleware, security headers, route protection map |
| `app/src/services/ClinicalCareServiceProxy.ts` | Authorizes the care operation with the verified principal |
| `app/src/repositories/PgFederatedUserRepository.ts`, `PgRevokedSessionRepository.ts` | `federated_users`, `revoked_login_sessions` |
| `app/src/infrastructure/db/authSchema.ts`, `database/03_auth.sql` | Idempotent DDL of the auth tables (applied on startup) |
| `app/public/index.html`, `app.js` | Sign-in page, in-memory bearer token, **Security & Tokens** tab |
| `app/scripts/auth-test.mjs` | Automated security scenarios |
| `docs/postman/MediTrack-Token-Auth.postman_collection.json` | Postman collection |
| `.env.example` | Documented configuration template (`.env` is git-ignored) |

## C. Endpoints

| Method | Route | Protection |
|---|---|---|
| GET | `/auth/providers` | public |
| GET | `/auth/{google,github,auth0}/login`, `/auth/{p}/callback` | OAuth flow (state + PKCE) |
| POST | `/auth/demo/login` | only if `ALLOW_DEMO_LOGIN=true` |
| GET | `/auth/me` | session |
| POST | `/auth/token` (`{ "ttlSeconds": n }` optional, shorter only) | session |
| GET | `/auth/auth0/token` | Auth0 session |
| POST | `/auth/jwt/inspect` | public (decodes and verifies) |
| POST | `/auth/logout` | session |
| GET | `/api/health` | public |
| GET | `/api/profile` | any valid token |
| GET / POST,PUT,PATCH,DELETE | `/api/patients`, `/api/appointments` | `read:records` / `write:records` |
| GET | `/api/doctors`, `/api/medicines`, `/api/prescriptions` | `read:records` |
| POST | `/api/care` | `write:care` |
| * | `/api/demo/*`, `/api/integration/*`, `PUT /api/medicines/:id/stock` | `run:demos` |
| GET | `/api/audit`, `/api/notifications`, `/api/activity`, `/api/observers` | `read:audit` |
| GET / PATCH | `/api/admin/users`, `/api/admin/users/:userKey/role` | `manage:users` |

## D. Configuration

```powershell
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # run twice: SESSION_SECRET and JWT_SECRET
docker compose up --build
```

1. **Google** — Google Cloud Console → *APIs & Services* → *OAuth consent screen* (External, add yourself as test user) → *Credentials* → *OAuth client ID* (Web application). Authorized redirect URI `http://localhost:3000/auth/google/callback`. Copy the ID and secret to `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
2. **GitHub** — *Settings* → *Developer settings* → *OAuth Apps* → *New OAuth App*. Homepage `http://localhost:3000`, callback `http://localhost:3000/auth/github/callback`. Generate a client secret → `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`.
3. **Auth0** — *Applications* → *Create Application* → *Regular Web Application*. Allowed Callback URLs `http://localhost:3000/auth/auth0/callback`, Allowed Logout URLs `http://localhost:3000`. *Applications* → *APIs* → *Create API*: identifier `https://meditrack-api` (= `AUTH0_AUDIENCE`), RS256; in its *Settings* enable **RBAC** and **Add Permissions in the Access Token**; in *Permissions* add `read:records write:records write:care read:audit run:demos manage:users`. *User Management* → *Roles*: create a role with some permissions and assign it to your user. Fill `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_AUDIENCE`.
4. Put your own e-mail in `ADMIN_EMAILS` to become ADMIN on the first login.

A provider without credentials is simply not offered on the sign-in page. Restart after editing `.env`: `docker compose up -d app`.

## E. Tests

| Scenario | Browser (Security & Tokens tab) | Script / Postman | Expected |
|---|---|---|---|
| Request without authentication | *1 · No token* | `GET /api/patients` without header | 401 |
| Valid access token | *2 · Valid token* | `Bearer <token>` | 200 |
| Invalid token (modified payload, `alg:none`, other key, unknown `iss`) | *3 · Invalid token*, JWT inspector | | 401 |
| Expired token | *4 · Expired token* (ttl 2 s) | `ttlSeconds: 2`, wait 8 s | 401 |
| Authenticated without permission | *5 · Insufficient permissions* | `recepcion` → `POST /api/care` | 403 |
| Logout, then same token | *6 · Logout, then retry* | `POST /auth/logout` | 401 |

```powershell
cd app
node scripts/auth-test.mjs
$env:AUTH0_TOKEN="<token copied from the Security & Tokens tab>"; node scripts/auth-test.mjs
```

**200** — authenticated and authorized. **401 Unauthorized** — the server does not know who is calling (no, malformed, tampered, expired, untrusted or revoked token); it includes `WWW-Authenticate: Bearer error="invalid_token"`. **403 Forbidden** — the caller is identified but lacks the permission (`error="insufficient_scope"`); re-authenticating with the same identity would not help.

The previous test scripts (`acid-test`, `concurrency-test`, `circuit-breaker-test`) now sign in through `/auth/demo/login` and send bearer tokens, so they need `ALLOW_DEMO_LOGIN=true`.

---

# MediTrack — The existing application

MediTrack registers the **medical care of an appointment and its prescription** in one real PostgreSQL transaction. It was built in the previous course assignments to demonstrate the ACID properties, the SOLID principles and the Proxy, Observer, Adapter and Circuit Breaker patterns.

## 1. Technology

| Layer | Technology |
|---|---|
| API and web server | TypeScript 7 on Node.js 24, Express 5 |
| Database | PostgreSQL 17, native SQL through `pg` with explicit `BEGIN` / `COMMIT` / `ROLLBACK` |
| Web interface | HTML, CSS and JavaScript without frameworks, served by the API |
| External service | Rust 1.90 (axum, tokio); simulates the pharmacy provider "FarmaRed" |
| Deployment | Docker Compose v2 (ports 3000, 4000 and 5433, configurable in `.env`) |

## 2. Database

Reference model: <https://github.com/dilnazgrewal/MediTrack> (SQLAlchemy), translated to PostgreSQL in `database/01_schema.sql`. Demo data: `database/02_seed.sql`. Authentication tables: `database/03_auth.sql`.

| Table | Purpose |
|---|---|
| `patients` | Main CRUD entity (logical deletion with `is_active`) |
| `doctors`, `departments` | Doctors and their departments |
| `appointments` | Locked with `FOR UPDATE`; goes from `scheduled` to `completed` |
| `prescriptions`, `prescription_medicines` | Prescription (one per appointment) and its items |
| `medicines` | Inventory decremented by the operation (`CHECK stock_quantity >= 0`) |
| `app_users`, `audit_log` | Seeded demo users and audit trail |
| `federated_users`, `user_sessions`, `revoked_login_sessions` | Google/GitHub/Auth0 users, web sessions and logout revocation |

Some stored values keep their original Spanish names because they are part of the existing data or of the external contract: the role `RECEPCIONISTA` (receptionist), the dispatch statuses `PENDIENTE` (pending) and `ENVIADA` (sent), the audit event types and the FarmaRed API fields.

## 3. Main operation: care and prescription

```
SELECT ... FOR UPDATE on the appointment
 → check status 'scheduled', active patient and active doctor
 → INSERT prescriptions
 → for each medicine: INSERT prescription_medicines + conditional UPDATE medicines
 → UPDATE appointments → 'completed'
 → COMMIT → event PRESCRIPCION_REGISTRADA → observers (audit, notification, activity, pharmacy)
```

Code: `app/src/services/ClinicalCareService.ts` and `app/src/infrastructure/db/PgTransactionRunner.ts`.

## 4. Tests of the existing features

```powershell
cd app
node scripts/acid-test.mjs              # ACID, Proxy, Observer, Adapter
node scripts/concurrency-test.mjs       # two concurrent HTTP clients
node scripts/circuit-breaker-test.mjs   # CLOSED → OPEN → HALF_OPEN → CLOSED
```

| Property | How to see it in the UI |
|---|---|
| Atomicity | *ACID demos → Atomicity*: a simulated error rolls back the whole transaction |
| Consistency | *ACID demos → Consistency*: seven invalid attempts are rejected and the invariants stay valid |
| Isolation | *ACID demos → Same appointment / Last unit of insulin*: only one of two clients succeeds |
| Durability | Restart the containers (`docker compose restart app postgres`): committed data remains |

## 5. Patterns

| Pattern | Location |
|---|---|
| Proxy | `app/src/services/ClinicalCareServiceProxy.ts` (authorization and audit before the real service) |
| Observer | `app/src/events/EventBus.ts`, `app/src/events/observers/` |
| Adapter | `app/src/integration/farmared/FarmaRedPharmacyAdapter.ts` |
| Circuit Breaker | `app/src/integration/CircuitBreaker.ts`, `ResilientPharmacyGateway.ts` |
| Dependency inversion | `app/src/container.ts` (composition root), `app/src/contracts/` |

## 6. Backup and restore

```powershell
docker compose exec postgres createdb -U meditrack meditrack_restore
docker compose exec postgres pg_restore -U meditrack -d meditrack_restore --no-owner /backup/BD_ReyesZambranoShadyaNicole.backup
```

The backup belongs to the previous assignment; the application creates the authentication tables on startup.

## 7. Troubleshooting

- **Port in use:** change `APP_PORT`, `POSTGRES_HOST_PORT` or `EXTERNAL_HOST_PORT` in `.env`. If `APP_PORT` changes, update `APP_BASE_URL`, `JWT_ISSUER` and the callback URLs registered at each provider.
- **"Callback URL mismatch" / "redirect_uri_mismatch":** the URL registered at the provider must match `<APP_BASE_URL>/auth/<provider>/callback` exactly.
- **"Unknown host" at Auth0:** `AUTH0_DOMAIN` must be the tenant domain shown in the Auth0 application settings.
- **"Service not found" at Auth0:** the API identifier in Auth0 must be equal to `AUTH0_AUDIENCE`.
- **Start from scratch:** `docker compose down -v` deletes all data; then `docker compose up --build`.
