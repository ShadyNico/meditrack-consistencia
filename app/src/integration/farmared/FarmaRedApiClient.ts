import { ExternalServiceError } from '../../domain/errors';

// ---------------------------------------------------------------------
// "SDK" del proveedor externo FarmaRed (ADAPTADO / adaptee).
// Su interfaz es DIFERENTE a la que usa la aplicación:
//
//   App:      gateway.sendPrescription(rx)                → DispatchReceipt
//   FarmaRed: registrarOrdenDespacho(codigoReceta, documentoPaciente,
//                                    lineas[], emitidaEpoch) → FarmaRedRespuesta
//
// Usa nombres en snake_case, fechas en epoch (segundos), códigos de
// producto propios y un campo "estado" textual.
// ---------------------------------------------------------------------

export interface FarmaRedLinea {
  codigo_producto: string;
  unidades: number;
  indicacion: string;
}

export interface FarmaRedRespuesta {
  estado: 'ACEPTADA' | 'RECHAZADA';
  numero_guia: string;
  fecha_proceso: number; // epoch en segundos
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
      const reason = e.name === 'TimeoutError' ? `sin respuesta en ${this.timeoutMs} ms` : e.message;
      throw new ExternalServiceError(`FarmaRed no disponible: ${reason}`);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new ExternalServiceError(`FarmaRed respondió HTTP ${res.status}`, text.slice(0, 200));
    }
    return (await res.json()) as FarmaRedRespuesta;
  }
}
