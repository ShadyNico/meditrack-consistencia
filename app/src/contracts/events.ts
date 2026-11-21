// Contratos del patrón Observer.

export interface DomainEvent<T = unknown> {
  type: string;
  occurredAt: string;
  payload: T;
}

export interface ObserverReaction {
  observer: string;
  ok: boolean;
  message: string;
}

/** Observador: reacciona a los eventos que le interesan. */
export interface EventObserver {
  readonly name: string;
  interestedIn(eventType: string): boolean;
  update(event: DomainEvent): Promise<string>;
}

/** Lo que necesita quien emite eventos (ISP: no necesita poder suscribir). */
export interface EventPublisher {
  publish(event: DomainEvent): Promise<ObserverReaction[]>;
}

/** Lo que necesita quien registra observadores (composición de la app). */
export interface EventSubscriptions {
  subscribe(observer: EventObserver): void;
  observers(): string[];
}

export const PRESCRIPTION_REGISTERED = 'PRESCRIPCION_REGISTRADA';

export interface PrescriptionRegisteredPayload {
  prescriptionId: number;
  appointmentId: number;
  diagnosis: string;
  createdBy: string;
  patient: { id: number; name: string; email: string | null };
  doctor: { id: number; name: string };
  items: Array<{ medicineId: number; medicineName: string; quantity: number; dosage: string }>;
}
