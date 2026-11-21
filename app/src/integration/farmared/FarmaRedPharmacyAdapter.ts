import type { DispatchReceipt, PharmacyGateway, PrescriptionDispatch } from '../../contracts/pharmacy';
import { ExternalServiceError } from '../../domain/errors';
import type { FarmaRedApiClient } from './FarmaRedApiClient';

/**
 * PATRÓN ADAPTER.
 *
 *   Aplicación → PharmacyGateway.sendPrescription(rx)
 *                        │
 *                FarmaRedPharmacyAdapter   (traduce)
 *                        │
 *   FarmaRedApiClient.registrarOrdenDespacho(codigo, documento, lineas, epoch)
 *
 * Transformaciones:
 *   prescriptionId 12          → codigo_receta "RX-000012"
 *   patientId 3                → documento_paciente "PAC-0003"
 *   items[]                    → lineas[] { codigo_producto "MED-007", unidades, indicacion }
 *   issuedAt (Date)            → emitida_epoch (segundos)
 *   { estado, numero_guia, fecha_proceso } → DispatchReceipt { provider, reference, acceptedAt ISO }
 */
export class FarmaRedPharmacyAdapter implements PharmacyGateway {
  readonly providerName = 'FarmaRed';

  constructor(private readonly client: FarmaRedApiClient) {}

  async sendPrescription(rx: PrescriptionDispatch): Promise<DispatchReceipt> {
    const codigoReceta = `RX-${String(rx.prescriptionId).padStart(6, '0')}`;
    const documento = `PAC-${String(rx.patientId).padStart(4, '0')}`;
    const lineas = rx.items.map((i) => ({
      codigo_producto: `MED-${String(i.medicineId).padStart(3, '0')}`,
      unidades: i.quantity,
      indicacion: `${i.medicineName} — ${i.dosage}`,
    }));
    const epoch = Math.floor(rx.issuedAt.getTime() / 1000);

    console.log(`[ADAPTER] sendPrescription(#${rx.prescriptionId}) → registrarOrdenDespacho("${codigoReceta}", "${documento}", ${lineas.length} líneas, ${epoch})`);
    const respuesta = await this.client.registrarOrdenDespacho(codigoReceta, documento, lineas, epoch);

    if (respuesta.estado !== 'ACEPTADA') {
      throw new ExternalServiceError(`FarmaRed rechazó la receta: ${respuesta.mensaje ?? 'sin detalle'}`);
    }
    return {
      provider: this.providerName,
      reference: respuesta.numero_guia,
      acceptedAt: new Date(respuesta.fecha_proceso * 1000).toISOString(),
    };
  }
}
