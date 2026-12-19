import type { TraceStep } from './database';
import type { ObserverReaction } from './events';
import type { PrescriptionItem, PrescriptionItemInput, Role } from '../domain/types';
import type { Principal } from '../auth/types';

/** Data of the "Care and prescription" business operation. */
export interface CareCommand {
  appointmentId: number;
  diagnosis: string;
  notes: string | null;
  items: PrescriptionItemInput[];
  /** Raises an error halfway through the transaction (atomicity demo). */
  simulateFailure?: boolean;
  /** Holds the locks for N ms before COMMIT (isolation demo). */
  holdMs?: number;
}

export interface RequestContext {
  username: string | null;
  channel: string;
  /**
   * Caller authenticated by the API middleware from a verified JWT (local or Auth0).
   * When present, the Proxy authorizes with its permissions instead of looking the
   * username up; internal demo scenarios run without it.
   */
  principal?: Principal;
}

export interface ProxyInfo {
  interceptedBy: string;
  user: string;
  role: Role | string;
  tokenSource?: string;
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
 * Common contract of the real service and its Proxy.
 * Thanks to it, the controller (client) does not know whether it talks to the
 * Proxy or to the real service (Liskov substitution + dependency inversion).
 */
export interface CareOperations {
  registerCare(cmd: CareCommand, ctx: RequestContext): Promise<CareResult>;
}
