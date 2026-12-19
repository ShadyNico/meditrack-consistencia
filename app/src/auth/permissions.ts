// Authorization model shared by locally issued JWTs and Auth0 access tokens.
//
// Permissions use the "action:resource" format that Auth0 RBAC puts in the
// "permissions" claim, so the same middleware can authorize both kinds of token:
//   - local JWT  -> permissions are derived from the user's role in MediTrack;
//   - Auth0 JWT  -> permissions are assigned in the Auth0 dashboard (API -> Permissions,
//                   User Management -> Roles) and arrive inside the token.

export const PERMISSIONS = {
  READ_RECORDS: 'read:records', // patients, appointments, prescriptions, doctors, medicines
  WRITE_RECORDS: 'write:records', // register/edit patients, schedule or cancel appointments
  WRITE_CARE: 'write:care', // transactional "care and prescription" operation
  READ_AUDIT: 'read:audit', // audit_log, notifications, activity log, observers
  RUN_DEMOS: 'run:demos', // ACID demonstrations and Circuit Breaker controls
  MANAGE_USERS: 'manage:users', // change the role of federated users
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** Application roles. GUEST is the least-privilege role given to new federated users. */
export type AppRole = 'ADMIN' | 'DOCTOR' | 'RECEPCIONISTA' | 'GUEST';
export const APP_ROLES: AppRole[] = ['ADMIN', 'DOCTOR', 'RECEPCIONISTA', 'GUEST'];

const P = PERMISSIONS;

export const ROLE_PERMISSIONS: Record<AppRole, Permission[]> = {
  ADMIN: Object.values(P),
  DOCTOR: [P.READ_RECORDS, P.WRITE_RECORDS, P.WRITE_CARE],
  RECEPCIONISTA: [P.READ_RECORDS, P.WRITE_RECORDS],
  GUEST: [],
};

export function permissionsForRole(role: AppRole): Permission[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === 'string' && (APP_ROLES as string[]).includes(value);
}
