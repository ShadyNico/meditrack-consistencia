// Validadores: responsabilidad única de comprobar datos de entrada.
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
  if (!Number.isInteger(n) || n <= 0) throw new ValidationError(`${label} inválido: ${String(raw)}`);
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

    if (!fullName) errors.push('El nombre completo es obligatorio');
    if (!dateOfBirth || !DATE_RE.test(dateOfBirth)) errors.push('La fecha de nacimiento debe tener formato YYYY-MM-DD');
    else if (new Date(dateOfBirth) > new Date()) errors.push('La fecha de nacimiento no puede ser futura');
    if (gender && !GENDERS.includes(gender)) errors.push('Género inválido (M, F u O)');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Correo electrónico inválido');
    if (bloodGroup && !BLOOD_GROUPS.includes(bloodGroup)) errors.push('Grupo sanguíneo inválido');

    if (errors.length) throw new ValidationError('Datos del paciente inválidos', errors);
    return { fullName: fullName!, dateOfBirth: dateOfBirth!, gender, email, bloodGroup };
  }
}

export class AppointmentValidator {
  validate(body: Record<string, unknown>): AppointmentInput {
    const errors: string[] = [];
    const appointmentDate = str(body.appointmentDate);
    const appointmentTime = str(body.appointmentTime);
    if (!appointmentDate || !DATE_RE.test(appointmentDate)) errors.push('Fecha inválida (YYYY-MM-DD)');
    if (!appointmentTime || !TIME_RE.test(appointmentTime)) errors.push('Hora inválida (HH:MM)');
    if (errors.length) throw new ValidationError('Datos de la cita inválidos', errors);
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
  /** Convierte el cuerpo HTTP en un comando validado. */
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
    if (!Number.isInteger(cmd.appointmentId) || cmd.appointmentId <= 0) errors.push('Debe seleccionar una cita válida');
    if (!cmd.diagnosis) errors.push('El diagnóstico es obligatorio');
    if (!cmd.items.length) errors.push('La receta debe incluir al menos un medicamento');
    const seen = new Set<number>();
    cmd.items.forEach((item: PrescriptionItemInput, idx: number) => {
      const n = idx + 1;
      if (!Number.isInteger(item.medicineId)) errors.push(`Ítem ${n}: medicamento inválido`);
      if (seen.has(item.medicineId)) errors.push(`Ítem ${n}: medicamento repetido`);
      seen.add(item.medicineId);
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) errors.push(`Ítem ${n}: la cantidad debe ser un entero mayor que cero`);
      if (!item.dosage) errors.push(`Ítem ${n}: la dosis es obligatoria`);
      if (!Number.isInteger(item.frequencyPerDay) || item.frequencyPerDay <= 0) errors.push(`Ítem ${n}: frecuencia inválida`);
      if (!Number.isInteger(item.durationDays) || item.durationDays <= 0) errors.push(`Ítem ${n}: duración inválida`);
    });
    const hold = cmd.holdMs ?? 0;
    if (!Number.isFinite(hold) || hold < 0 || hold > 15000) errors.push('holdMs debe estar entre 0 y 15000');
    if (errors.length) throw new ValidationError('La solicitud de atención es inválida', errors);
  }
}
