import { CircuitOpenError } from '../domain/errors';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitEvent {
  at: string;
  kind: 'TRANSITION' | 'TRIAL' | 'SUCCESS' | 'FAILURE' | 'REJECTED';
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
 * CIRCUIT BREAKER PATTERN.
 *
 *  CLOSED ──(N consecutive failures)─▶ OPEN ──(openTimeoutMs)──▶ HALF_OPEN
 *     ▲                                   ▲                          │
 *     └────────(trial call OK)─────────────┼──────────────────────────┤
 *                                         └──(trial call fails)──────┘
 *
 *  - CLOSED: calls go through; consecutive failures are counted.
 *  - OPEN: calls are rejected immediately WITHOUT contacting the service.
 *  - HALF_OPEN: ONE trial call is allowed.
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
      this.record('REJECTED', `Call blocked: circuit OPEN (trial in ${Math.ceil(retryIn / 1000)} s)`);
      throw new CircuitOpenError(this.name, retryIn);
    }
    if (this.state === 'HALF_OPEN') {
      if (this.trialInFlight) {
        this.totals.rejected++;
        this.record('REJECTED', 'Call blocked: a trial call is already in progress (HALF_OPEN)');
        throw new CircuitOpenError(this.name, 0);
      }
      this.trialInFlight = true;
      this.record('TRIAL', 'HALF_OPEN: sending a trial call to the external service');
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
      this.transition('CLOSED', 'Trial call succeeded → the service recovered');
      return;
    }
    if (this.consecutiveFailures > 0) this.consecutiveFailures = 0;
    this.record('SUCCESS', 'Call succeeded');
  }

  private onFailure(err: Error): void {
    this.totals.failure++;
    if (this.state === 'HALF_OPEN') {
      this.trialInFlight = false;
      this.record('FAILURE', `Trial call failed: ${err.message}`);
      this.open('The trial call failed → the service is still down');
      return;
    }
    this.consecutiveFailures++;
    this.record('FAILURE', `Failure ${this.consecutiveFailures}/${this.failureThreshold}: ${err.message}`);
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.open(`Threshold of ${this.failureThreshold} consecutive failures reached`);
    }
  }

  private open(reason: string): void {
    this.openedAt = Date.now();
    this.transition('OPEN', `${reason}. Calls are suspended for ${this.openTimeoutMs / 1000} s`);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.transition('HALF_OPEN', 'Waiting time elapsed: the next call will be a trial');
    }, this.openTimeoutMs);
    this.timer.unref();
  }

  private transition(to: CircuitState, message: string): void {
    const from = this.state;
    this.state = to;
    if (to === 'CLOSED') this.openedAt = null;
    this.record('TRANSITION', `${from} → ${to}: ${message}`);
  }

  private record(kind: CircuitEvent['kind'], message: string): void {
    const event: CircuitEvent = { at: new Date().toISOString(), kind, state: this.state, message };
    this.history.unshift(event);
    if (this.history.length > 60) this.history.pop();
    console.log(`[CIRCUIT ${this.name}] [${this.state}] ${message}`);
  }
}
