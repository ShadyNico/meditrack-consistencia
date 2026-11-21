import type { TraceStep } from './database';
import type { ObserverReaction } from './events';
import type { PrescriptionItem, PrescriptionItemInput, Role } from '../domain/types';

/** Datos de la operación de negocio "Atención y prescripción". */
export interface CareCommand {
  appointmentId: number;
  diagnosis: string;
  notes: string | null;
  items: PrescriptionItemInput[];
  /** Provoca un error a mitad de la transacción (demostración de atomicidad). */
  simulateFailure?: boolean;
  /** Mantiene los bloqueos N ms antes del COMMIT (demostración de aislamiento). */
  holdMs?: number;
}

export interface RequestContext {
  username: string | null;
  channel: string;
}

export interface ProxyInfo {
  interceptedBy: string;
  user: string;
  role: Role;
  interceptedAt: string;
  durationMs: number;
}

export interface CareResult {
  prescriptionId: number;
  appointmentId: number;
  patientName: string;
  doctorName: string;
  items: PrescriptionItem[];
  trace: TraceStep[];
  reactions: ObserverReaction[];
  proxy?: ProxyInfo;
}

/**
 * Contrato común del servicio real y de su Proxy.
 * Gracias a él, el controlador (cliente) no sabe si habla con el Proxy
 * o con el servicio real (sustitución de Liskov + inversión de dependencias).
 */
export interface CareOperations {
  registerCare(cmd: CareCommand, ctx: RequestContext): Promise<CareResult>;
}
