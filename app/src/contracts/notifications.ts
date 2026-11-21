// Contrato de notificaciones. Cualquier canal (consola, correo simulado,
// SMS futuro…) puede usarse donde se espera NotificationChannel (LSP).

export interface Notification {
  to: string;
  subject: string;
  body: string;
}

export interface NotificationChannel {
  readonly channelName: string;
  send(notification: Notification): Promise<void>;
}
