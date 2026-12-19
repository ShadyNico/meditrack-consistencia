import type {
  DomainEvent,
  EventObserver,
  EventPublisher,
  EventSubscriptions,
  ObserverReaction,
} from '../contracts/events';

/**
 * OBSERVER PATTERN — Subject.
 * Keeps the list of observers and notifies them of each event.
 * A failing observer affects neither the others nor the transaction
 * (which already committed before publishing).
 *
 * Open/Closed: adding a new reaction = registering a new
 * observer in container.ts; ClinicalCareService does not change.
 */
export class EventBus implements EventPublisher, EventSubscriptions {
  private readonly registered: EventObserver[] = [];

  subscribe(observer: EventObserver): void {
    this.registered.push(observer);
    console.log(`[OBSERVER] subscribed: ${observer.name}`);
  }

  observers(): string[] {
    return this.registered.map((o) => o.name);
  }

  async publish(event: DomainEvent): Promise<ObserverReaction[]> {
    const targets = this.registered.filter((o) => o.interestedIn(event.type));
    console.log(`[OBSERVER] event ${event.type} → notifying ${targets.length} observers`);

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
