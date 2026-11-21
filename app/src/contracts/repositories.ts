// Segregación de interfaces (ISP): cada consumidor depende solo de las
// operaciones que necesita. Las implementaciones PostgreSQL pueden
// implementar varios contratos a la vez.

import type { Queryable } from './database';
import type {
  Appointment,
  AppointmentForCare,
  AppointmentInput,
  Doctor,
  Medicine,
  Patient,
  PatientInput,
  Prescription,
  PrescriptionItemInput,
  UserIdentity,
} from '../domain/types';

// ---------- Pacientes ----------
export interface PatientReader {
  findAll(db: Queryable, opts: { includeInactive: boolean }): Promise<Patient[]>;
  findById(db: Queryable, id: number): Promise<Patient | null>;
}

export interface PatientWriter {
  create(db: Queryable, input: PatientInput): Promise<Patient>;
  update(db: Queryable, id: number, input: PatientInput): Promise<Patient | null>;
  setActive(db: Queryable, id: number, active: boolean): Promise<Patient | null>;
}

// ---------- Médicos ----------
export interface DoctorReader {
  findAll(db: Queryable): Promise<Doctor[]>;
  findById(db: Queryable, id: number): Promise<Doctor | null>;
}

// ---------- Citas ----------
export interface AppointmentReader {
  findAll(db: Queryable, filter: { status?: string }): Promise<Appointment[]>;
  findById(db: Queryable, id: number): Promise<Appointment | null>;
}

export interface AppointmentWriter {
  create(db: Queryable, input: AppointmentInput): Promise<Appointment>;
  cancel(db: Queryable, id: number): Promise<boolean>;
}

/** Operaciones usadas exclusivamente por la transacción de atención. */
export interface AppointmentCareLock {
  lockForCare(db: Queryable, id: number): Promise<AppointmentForCare | null>;
  markCompleted(db: Queryable, id: number): Promise<void>;
}

// ---------- Medicamentos ----------
export interface MedicineCatalog {
  findAll(db: Queryable): Promise<Medicine[]>;
  findById(db: Queryable, id: number): Promise<Medicine | null>;
}

export interface MedicineStock {
  /** Descuenta stock solo si alcanza. Devuelve null si no hay suficiente. */
  decrementStock(db: Queryable, medicineId: number, quantity: number): Promise<Medicine | null>;
  setStock(db: Queryable, medicineId: number, stock: number): Promise<Medicine | null>;
}

// ---------- Recetas ----------
export interface PrescriptionWriter {
  create(
    db: Queryable,
    data: { appointmentId: number; diagnosis: string; notes: string | null; createdBy: string },
  ): Promise<{ prescriptionId: number; createdAt: string }>;
  addItem(db: Queryable, prescriptionId: number, item: PrescriptionItemInput): Promise<void>;
}

export interface PrescriptionReader {
  findRecent(db: Queryable, limit: number): Promise<Prescription[]>;
  findById(db: Queryable, id: number): Promise<Prescription | null>;
  findPendingDispatch(db: Queryable): Promise<Prescription[]>;
}

export interface PrescriptionDispatchTracker {
  markDispatched(db: Queryable, prescriptionId: number, reference: string): Promise<void>;
}

// ---------- Auditoría y usuarios ----------
export interface AuditEntry {
  eventType: string;
  username: string | null;
  entity: string | null;
  entityId: number | null;
  outcome: 'OK' | 'AUTORIZADO' | 'DENEGADO' | 'FALLIDO';
  detail?: Record<string, unknown>;
}

export interface AuditWriter {
  record(entry: AuditEntry): Promise<void>;
}

export interface AuditReader {
  latest(limit: number): Promise<Array<AuditEntry & { auditId: number; createdAt: string }>>;
}

export interface UserDirectory {
  findByUsername(username: string): Promise<UserIdentity | null>;
  findAll(): Promise<UserIdentity[]>;
}
