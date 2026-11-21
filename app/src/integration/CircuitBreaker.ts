import { CircuitOpenError } from '../domain/errors';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitEvent {
  at: string;
  kind: 'TRANSICION' | 'PRUEBA' | 'EXITO' | 'FALLO' | 'RECHAZADA';
  state: CircuitState;
  message: string;
}

export interface CircuitSnapshot {
  name: string;
  state: CircuitState;
  consecutiveFailures: number;
  failureThreshold: number;
  openTimeoutMs: number;
  openedAt: string | null;
  nextTrialAt: string | null;
  totals: { success: number; failure: number; rejected: number };
  history: CircuitEvent[];
}

export interface CircuitStateProvider {
  snapshot(): CircuitSnapshot;
}

/**
 * PATRÓN CIRCUIT BREAKER.
 *
 *  CLOSED ──(N fallos consecutivos)──▶ OPEN ──(openTimeoutMs)──▶ HALF_OPEN
 *     ▲                                   ▲                          │
 *     └────────(llamada de prueba OK)─────┼──────────────────────────┤
 *                                         └──(llamada de prueba falla)┘
 *
 *  - CLOSED: las llamadas pasan; se cuentan los fallos consecutivos.
 *  - OPEN: las llamadas se rechazan de inmediato SIN contactar al servicio.
 *  - HALF_OPEN: se permite UNA llamada de prueba.
 */
export class CircuitBreaker implements CircuitStateProvider {
  private state: CircuitState = 'CLOSED';
  private consecutiveFailures = 0;
  private openedAt: number | null = null;
  private trialInFlight = false;
  private timer: NodeJS.Timeout | null = null;
  private readonly totals = { success: 0, failure: 0, rejected: 0 };
  private readonly history: CircuitEvent[] = [];

  constructor(
    private readonly name: string,
    private readonly failureThreshold: number,
    private readonly openTimeoutMs: number,
  ) {}

  async execute<T>(operation: () => Promise<T>): Promise<T> {
    if (this.state === 'OPEN') {
      this.totals.rejected++;
      const retryIn = Math.max(0, (this.openedAt ?? 0) + this.openTimeoutMs - Date.now());
      this.record('RECHAZADA', `Llamada bloqueada: circuito OPEN (prueba en ${Math.ceil(retryIn / 1000)} s)`);
      throw new CircuitOpenError(this.name, retryIn);
    }
    if (this.state === 'HALF_OPEN') {
      if (this.trialInFlight) {
        this.totals.rejected++;
        this.record('RECHAZADA', 'Llamada bloqueada: ya hay una llamada de prueba en curso (HALF_OPEN)');
        throw new CircuitOpenError(this.name, 0);
      }
      this.trialInFlight = true;
      this.record('PRUEBA', 'HALF_OPEN: enviando llamada de prueba al servicio externo');
    }

    try {
      const result = await operation();
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure(err as Error);
      throw err;
    }
  }

  snapshot(): CircuitSnapshot {
    return {
      name: this.name,
      state: this.state,
      consecutiveFailures: this.consecutiveFailures,
      failureThreshold: this.failureThreshold,
      openTimeoutMs: this.openTimeoutMs,
      openedAt: this.openedAt ? new Date(this.openedAt).toISOString() : null,
      nextTrialAt: this.state === 'OPEN' && this.openedAt ? new Date(this.openedAt + this.openTimeoutMs).toISOString() : null,
      totals: { ...this.totals },
      history: [...this.history],
    };
  }

  private onSuccess(): void {
    this.totals.success++;
    if (this.state === 'HALF_OPEN') {
      this.trialInFlight = false;
      this.consecutiveFailures = 0;
      this.transition('CLOSED', 'Llamada de prueba exitosa → el servicio se recuperó');
      return;
    }
    if (this.consecutiveFailures > 0) this.consecutiveFailures = 0;
    this.record('EXITO', 'Llamada exitosa');
  }

  private onFailure(err: Error): void {
    this.totals.failure++;
    if (this.state === 'HALF_OPEN') {
      this.trialInFlight = false;
      this.record('FALLO', `Llamada de prueba falló: ${err.message}`);
      this.open('La llamada de prueba falló → el servicio sigue caído');
      return;
    }
    this.consecutiveFailures++;
    this.record('FALLO', `Fallo ${this.consecutiveFailures}/${this.failureThreshold}: ${err.message}`);
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.open(`Se alcanzó el umbral de ${this.failureThreshold} fallos consecutivos`);
    }
  }

  private open(reason: string): void {
    this.openedAt = Date.now();
    this.transition('OPEN', `${reason}. Se suspenden las llamadas por ${this.openTimeoutMs / 1000} s`);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.transition('HALF_OPEN', 'Tiempo de espera cumplido: la próxima llamada será de prueba');
    }, this.openTimeoutMs);
    this.timer.unref();
  }

  private transition(to: CircuitState, message: string): void {
    const from = this.state;
    this.state = to;
    if (to === 'CLOSED') this.openedAt = null;
    this.record('TRANSICION', `${from} → ${to}: ${message}`);
  }

  private record(kind: CircuitEvent['kind'], message: string): void {
    const event: CircuitEvent = { at: new Date().toISOString(), kind, state: this.state, message };
    this.history.unshift(event);
    if (this.history.length > 60) this.history.pop();
    console.log(`[CIRCUIT ${this.name}] [${this.state}] ${message}`);
  }
}
