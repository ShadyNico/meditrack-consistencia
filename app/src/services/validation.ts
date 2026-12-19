// Validators: single responsibility of checking input data.
import { ValidationError } from '../domain/errors';
import type { AppointmentInput, Gender, PatientInput, PrescriptionItemInput } from '../domain/types';
import type { CareCommand } from '../contracts/care';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS: Gender[] = ['M', 'F', 'O'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

export function parseId(raw: unknown, label = 'id'): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new ValidationError(`Invalid ${label}: ${String(raw)}`);
  return n;
}

export class PatientValidator {
  validate(body: Record<string, unknown>): PatientInput {
    const errors: string[] = [];
    const fullName = str(body.fullName);
    const dateOfBirth = str(body.dateOfBirth);
    const gender = str(body.gender) as Gender | null;
    const email = str(body.email);
    const bloodGroup = str(body.bloodGroup);

    if (!fullName) errors.push('The full name is required');
    if (!dateOfBirth || !DATE_RE.test(dateOfBirth)) errors.push('The date of birth must use the YYYY-MM-DD format');
    else if (new Date(dateOfBirth) > new Date()) errors.push('The date of birth cannot be in the future');
    if (gender && !GENDERS.includes(gender)) errors.push('Invalid gender (M, F or O)');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Invalid e-mail address');
    if (bloodGroup && !BLOOD_GROUPS.includes(bloodGroup)) errors.push('Invalid blood group');

    if (errors.length) throw new ValidationError('Invalid patient data', errors);
    return { fullName: fullName!, dateOfBirth: dateOfBirth!, gender, email, bloodGroup };
  }
}

export class AppointmentValidator {
  validate(body: Record<string, unknown>): AppointmentInput {
    const errors: string[] = [];
    const appointmentDate = str(body.appointmentDate);
    const appointmentTime = str(body.appointmentTime);
    if (!appointmentDate || !DATE_RE.test(appointmentDate)) errors.push('Invalid date (YYYY-MM-DD)');
    if (!appointmentTime || !TIME_RE.test(appointmentTime)) errors.push('Invalid time (HH:MM)');
    if (errors.length) throw new ValidationError('Invalid appointment data', errors);
    return {
      patientId: parseId(body.patientId, 'patientId'),
      doctorId: parseId(body.doctorId, 'doctorId'),
      appointmentDate: appointmentDate!,
      appointmentTime: appointmentTime!,
      reason: str(body.reason),
    };
  }
}

export class CareCommandValidator {
  /** Turns the HTTP body into a validated command. */
  parse(body: Record<string, unknown>): CareCommand {
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const cmd: CareCommand = {
      appointmentId: Number(body.appointmentId),
      diagnosis: str(body.diagnosis) ?? '',
      notes: str(body.notes),
      items: rawItems.map((i: Record<string, unknown>) => ({
        medicineId: Number(i.medicineId),
        quantity: Number(i.quantity),
        dosage: str(i.dosage) ?? '',
        frequencyPerDay: Number(i.frequencyPerDay),
        durationDays: Number(i.durationDays),
      })),
      simulateFailure: body.simulateFailure === true || body.simulateFailure === 'true',
      holdMs: body.holdMs === undefined || body.holdMs === '' ? 0 : Number(body.holdMs),
    };
    this.validate(cmd);
    return cmd;
  }

  validate(cmd: CareCommand): void {
    const errors: string[] = [];
    if (!Number.isInteger(cmd.appointmentId) || cmd.appointmentId <= 0) errors.push('Select a valid appointment');
    if (!cmd.diagnosis) errors.push('The diagnosis is required');
    if (!cmd.items.length) errors.push('The prescription must include at least one medicine');
    const seen = new Set<number>();
    cmd.items.forEach((item: PrescriptionItemInput, idx: number) => {
      const n = idx + 1;
      if (!Number.isInteger(item.medicineId)) errors.push(`Item ${n}: invalid medicine`);
      if (seen.has(item.medicineId)) errors.push(`Item ${n}: repeated medicine`);
      seen.add(item.medicineId);
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) errors.push(`Item ${n}: the quantity must be an integer greater than zero`);
      if (!item.dosage) errors.push(`Item ${n}: the dosage is required`);
      if (!Number.isInteger(item.frequencyPerDay) || item.frequencyPerDay <= 0) errors.push(`Item ${n}: invalid frequency`);
      if (!Number.isInteger(item.durationDays) || item.durationDays <= 0) errors.push(`Item ${n}: invalid duration`);
    });
    const hold = cmd.holdMs ?? 0;
    if (!Number.isFinite(hold) || hold < 0 || hold > 15000) errors.push('holdMs must be between 0 and 15000');
    if (errors.length) throw new ValidationError('The care request is invalid', errors);
  }
}
