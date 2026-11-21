import type {
  DomainEvent,
  EventObserver,
  EventPublisher,
  EventSubscriptions,
  ObserverReaction,
} from '../contracts/events';

/**
 * PATRÓN OBSERVER — Sujeto.
 * Mantiene la lista de observadores y les notifica cada evento.
 * Un observador que falla no afecta a los demás ni a la transacción
 * (que ya hizo COMMIT antes de publicar).
 *
 * Abierto/Cerrado: agregar una nueva reacción = registrar un nuevo
 * observador en container.ts; ClinicalCareService no se modifica.
 */
export class EventBus implements EventPublisher, EventSubscriptions {
  private readonly registered: EventObserver[] = [];

  subscribe(observer: EventObserver): void {
    this.registered.push(observer);
    console.log(`[OBSERVER] suscrito: ${observer.name}`);
  }

  observers(): string[] {
    return this.registered.map((o) => o.name);
  }

  async publish(event: DomainEvent): Promise<ObserverReaction[]> {
    const targets = this.registered.filter((o) => o.interestedIn(event.type));
    console.log(`[OBSERVER] evento ${event.type} → notificando a ${targets.length} observadores`);

    const settled = await Promise.allSettled(targets.map((o) => o.update(event)));
    return settled.map((r, i) => {
      const reaction: ObserverReaction =
        r.status === 'fulfilled'
          ? { observer: targets[i].name, ok: true, message: r.value }
          : { observer: targets[i].name, ok: false, message: (r.reason as Error)?.message ?? String(r.reason) };
      console.log(`[OBSERVER]   ${reaction.ok ? '✔' : '✖'} ${reaction.observer}: ${reaction.message}`);
      return reaction;
    });
  }
}
