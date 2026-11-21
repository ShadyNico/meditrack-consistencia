import { ExternalServiceError } from '../../domain/errors';

export type ExternalMode = 'up' | 'down' | 'slow';

/** Cliente del panel de administración del servicio simulado (solo para las demos). */
export class FarmaRedAdminClient {
  constructor(private readonly baseUrl: string) {}

  async getStatus(): Promise<{ reachable: boolean; mode?: ExternalMode; processed?: number }> {
    try {
      const res = await fetch(`${this.baseUrl}/admin/mode`, { signal: AbortSignal.timeout(1500) });
      return { reachable: true, ...(await res.json()) };
    } catch {
      return { reachable: false };
    }
  }

  async setMode(mode: ExternalMode): Promise<{ mode: ExternalMode }> {
    try {
      const res = await fetch(`${this.baseUrl}/admin/mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
        signal: AbortSignal.timeout(1500),
      });
      return (await res.json()) as { mode: ExternalMode };
    } catch (err) {
      throw new ExternalServiceError(`No se pudo cambiar el modo del servicio externo: ${(err as Error).message}`);
    }
  }
}
