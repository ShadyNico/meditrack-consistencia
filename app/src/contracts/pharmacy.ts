// Interfaz que USA la aplicación para enviar recetas a una farmacia.
// El proveedor externo (FarmaRed) expone una interfaz distinta; el
// Adapter se encarga de la traducción.

export interface PrescriptionDispatch {
  prescriptionId: number;
  patientId: number;
  patientName: string;
  issuedAt: Date;
  items: Array<{ medicineId: number; medicineName: string; quantity: number; dosage: string }>;
}

export interface DispatchReceipt {
  provider: string;
  reference: string;
  acceptedAt: string;
}

export interface PharmacyGateway {
  readonly providerName: string;
  sendPrescription(rx: PrescriptionDispatch): Promise<DispatchReceipt>;
}
