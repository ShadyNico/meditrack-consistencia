// Interface segregation (ISP): each consumer depends only on the
// operations it needs. The PostgreSQL implementations may
// implement several contracts at once.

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

// ---------- Patients ----------
export interface PatientReader {
  findAll(db: Queryable, opts: { includeInactive: boolean }): Promise<Patient[]>;
  findById(db: Queryable, id: number): Promise<Patient | null>;
}

export interface PatientWriter {
  create(db: Queryable, input: PatientInput): Promise<Patient>;
  update(db: Queryable, id: number, input: PatientInput): Promise<Patient | null>;
  setActive(db: Queryable, id: number, active: boolean): Promise<Patient | null>;
}

// ---------- Doctors ----------
export interface DoctorReader {
  findAll(db: Queryable): Promise<Doctor[]>;
  findById(db: Queryable, id: number): Promise<Doctor | null>;
}

// ---------- Appointments ----------
export interface AppointmentReader {
  findAll(db: Queryable, filter: { status?: string }): Promise<Appointment[]>;
  findById(db: Queryable, id: number): Promise<Appointment | null>;
}

export interface AppointmentWriter {
  create(db: Queryable, input: AppointmentInput): Promise<Appointment>;
  cancel(db: Queryable, id: number): Promise<boolean>;
}

/** Operations used only by the care transaction. */
export interface AppointmentCareLock {
  lockForCare(db: Queryable, id: number): Promise<AppointmentForCare | null>;
  markCompleted(db: Queryable, id: number): Promise<void>;
}

// ---------- Medicines ----------
export interface MedicineCatalog {
  findAll(db: Queryable): Promise<Medicine[]>;
  findById(db: Queryable, id: number): Promise<Medicine | null>;
}

export interface MedicineStock {
  /** Decrements stock only if there is enough. Returns null otherwise. */
  decrementStock(db: Queryable, medicineId: number, quantity: number): Promise<Medicine | null>;
  setStock(db: Queryable, medicineId: number, stock: number): Promise<Medicine | null>;
}

// ---------- Prescriptions ----------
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

// ---------- Audit and users ----------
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
