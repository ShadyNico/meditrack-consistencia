// Contracts of the Observer pattern.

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

/** Observer: reacts to the events it is interested in. */
export interface EventObserver {
  readonly name: string;
  interestedIn(eventType: string): boolean;
  update(event: DomainEvent): Promise<string>;
}

/** What an event emitter needs (ISP: it does not need to subscribe). */
export interface EventPublisher {
  publish(event: DomainEvent): Promise<ObserverReaction[]>;
}

/** What the code that registers observers needs (application composition). */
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
