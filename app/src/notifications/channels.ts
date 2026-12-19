import type { Notification, NotificationChannel } from '../contracts/notifications';

/** Channel 1: prints the notification to the console. */
export class ConsoleNotificationChannel implements NotificationChannel {
  readonly channelName = 'Console';

  async send(n: Notification): Promise<void> {
    console.log(`[NOTIFICATION] to=${n.to} | ${n.subject} | ${n.body}`);
  }
}

export interface OutboxMessage extends Notification {
  sentAt: string;
}

/**
 * Channel 2: SIMULATED e-mail. It does not use a commercial service;
 * the message is kept in an in-memory outbox visible in the UI.
 * It can be used wherever a NotificationChannel is expected (LSP).
 */
export class SimulatedEmailChannel implements NotificationChannel {
  readonly channelName = 'E-mail (simulated)';
  private readonly outbox: OutboxMessage[] = [];

  async send(n: Notification): Promise<void> {
    this.outbox.unshift({ ...n, sentAt: new Date().toISOString() });
    if (this.outbox.length > 50) this.outbox.pop();
    console.log(`[Simulated EMAIL] sent to ${n.to}: "${n.subject}"`);
  }

  messages(): OutboxMessage[] {
    return [...this.outbox];
  }
}
