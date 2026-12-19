import { ExternalServiceError } from '../../domain/errors';

// ---------------------------------------------------------------------
// "SDK" of the external provider FarmaRed (ADAPTEE).
// Its interface is DIFFERENT from the one the application uses:
//
//   App:      gateway.sendPrescription(rx)                → DispatchReceipt
//   FarmaRed: registrarOrdenDespacho(codigoReceta, documentoPaciente,
//                                    lineas[], emitidaEpoch) → FarmaRedRespuesta
//
// It uses Spanish snake_case names, epoch dates (seconds), its own
// product codes and a textual "estado" (status) field.
// ---------------------------------------------------------------------

export interface FarmaRedLinea {
  codigo_producto: string;
  unidades: number;
  indicacion: string;
}

export interface FarmaRedRespuesta {
  estado: 'ACEPTADA' | 'REJECTED';
  numero_guia: string;
  fecha_proceso: number; // epoch in seconds
  mensaje?: string;
}

export class FarmaRedApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs: number,
  ) {}

  async registrarOrdenDespacho(
    codigoReceta: string,
    documentoPaciente: string,
    lineas: FarmaRedLinea[],
    emitidaEpoch: number,
  ): Promise<FarmaRedRespuesta> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/farmared/v2/ordenes-despacho`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codigo_receta: codigoReceta,
          documento_paciente: documentoPaciente,
          lineas,
          emitida_epoch: emitidaEpoch,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const e = err as Error;
      const reason = e.name === 'TimeoutError' ? `no response in ${this.timeoutMs} ms` : e.message;
      throw new ExternalServiceError(`FarmaRed unavailable: ${reason}`);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new ExternalServiceError(`FarmaRed answered HTTP ${res.status}`, text.slice(0, 200));
    }
    return (await res.json()) as FarmaRedRespuesta;
  }
}
