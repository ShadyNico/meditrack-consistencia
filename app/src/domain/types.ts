// Tipos del dominio MediTrack (sin dependencias de infraestructura).

export type Gender = 'M' | 'F' | 'O';
export type AppointmentStatus = 'scheduled' | 'completed' | 'cancelled';
export type Role = 'DOCTOR' | 'RECEPCIONISTA' | 'ADMIN';
export type DispatchStatus = 'PENDIENTE' | 'ENVIADA';

export interface Patient {
  patientId: number;
  fullName: string;
  dateOfBirth: string;
  gender: Gender | null;
  email: string | null;
  bloodGroup: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string | null;
}

export interface PatientInput {
  fullName: string;
  dateOfBirth: string;
  gender: Gender | null;
  email: string | null;
  bloodGroup: string | null;
}

export interface Doctor {
  doctorId: number;
  fullName: string;
  specialization: string;
  email: string | null;
  departmentName: string;
  isActive: boolean;
}

export interface Appointment {
  appointmentId: number;
  patientId: number;
  patientName: string;
  doctorId: number;
  doctorName: string;
  appointmentDate: string;
  appointmentTime: string;
  reason: string | null;
  status: AppointmentStatus;
  completedAt: string | null;
}

export interface AppointmentInput {
  patientId: number;
  doctorId: number;
  appointmentDate: string;
  appointmentTime: string;
  reason: string | null;
}

/** Cita bloqueada (SELECT ... FOR UPDATE) con los datos necesarios para atenderla. */
export interface AppointmentForCare {
  appointmentId: number;
  status: AppointmentStatus;
  patientId: number;
  patientName: string;
  patientEmail: string | null;
  patientActive: boolean;
  doctorId: number;
  doctorName: string;
  doctorActive: boolean;
}

export interface Medicine {
  medicineId: number;
  name: string;
  unitPrice: number;
  stockQuantity: number;
  isDiscontinued: boolean;
}

export interface PrescriptionItemInput {
  medicineId: number;
  quantity: number;
  dosage: string;
  frequencyPerDay: number;
  durationDays: number;
}

export interface PrescriptionItem extends PrescriptionItemInput {
  medicineName: string;
}

export interface Prescription {
  prescriptionId: number;
  appointmentId: number;
  patientId: number;
  patientName: string;
  doctorName: string;
  diagnosis: string;
  notes: string | null;
  createdBy: string;
  dispatchStatus: DispatchStatus;
  dispatchReference: string | null;
  createdAt: string;
  items: PrescriptionItem[];
}

export interface UserIdentity {
  username: string;
  fullName: string;
  role: Role;
  doctorId: number | null;
  isActive: boolean;
}
