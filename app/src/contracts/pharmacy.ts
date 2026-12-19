// Interface USED by the application to send prescriptions to a pharmacy.
// The external provider (FarmaRed) exposes a different interface; the
// Adapter takes care of the translation.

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
