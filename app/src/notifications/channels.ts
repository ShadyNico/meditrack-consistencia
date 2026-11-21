import type { Notification, NotificationChannel } from '../contracts/notifications';

/** Canal 1: imprime la notificación en consola. */
export class ConsoleNotificationChannel implements NotificationChannel {
  readonly channelName = 'Consola';

  async send(n: Notification): Promise<void> {
    console.log(`[NOTIFICACIÓN] para=${n.to} | ${n.subject} | ${n.body}`);
  }
}

export interface OutboxMessage extends Notification {
  sentAt: string;
}

/**
 * Canal 2: correo electrónico SIMULADO. No usa un servicio comercial;
 * guarda el mensaje en una bandeja de salida en memoria visible en la UI.
 * Puede usarse en cualquier lugar donde se espere NotificationChannel (LSP).
 */
export class SimulatedEmailChannel implements NotificationChannel {
  readonly channelName = 'Email (simulado)';
  private readonly outbox: OutboxMessage[] = [];

  async send(n: Notification): Promise<void> {
    this.outbox.unshift({ ...n, sentAt: new Date().toISOString() });
    if (this.outbox.length > 50) this.outbox.pop();
    console.log(`[EMAIL simulado] enviado a ${n.to}: "${n.subject}"`);
  }

  messages(): OutboxMessage[] {
    return [...this.outbox];
  }
}
