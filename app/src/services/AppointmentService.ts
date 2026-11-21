import type { Queryable } from '../contracts/database';
import type { AppointmentReader, AppointmentWriter, DoctorReader, PatientReader } from '../contracts/repositories';
import { BusinessRuleError, NotFoundError } from '../domain/errors';
import type { Appointment } from '../domain/types';
import { AppointmentValidator } from './validation';

export class AppointmentService {
  constructor(
    private readonly db: Queryable,
    private readonly appointments: AppointmentReader & AppointmentWriter,
    private readonly patients: PatientReader,
    private readonly doctors: DoctorReader,
    private readonly validator: AppointmentValidator,
  ) {}

  list(status?: string): Promise<Appointment[]> {
    return this.appointments.findAll(this.db, { status });
  }

  async create(body: Record<string, unknown>): Promise<Appointment> {
    const input = this.validator.validate(body);
    const patient = await this.patients.findById(this.db, input.patientId);
    if (!patient) throw new NotFoundError(`Paciente #${input.patientId} no existe`);
    if (!patient.isActive) throw new BusinessRuleError(`El paciente "${patient.fullName}" está inactivo`);
    const doctor = await this.doctors.findById(this.db, input.doctorId);
    if (!doctor) throw new NotFoundError(`Médico #${input.doctorId} no existe`);
    if (!doctor.isActive) throw new BusinessRuleError(`El médico "${doctor.fullName}" está inactivo`);
    // El horario duplicado lo rechaza la restricción UNIQUE uq_doctor_slot.
    return this.appointments.create(this.db, input);
  }

  async cancel(id: number): Promise<void> {
    const ok = await this.appointments.cancel(this.db, id);
    if (!ok) throw new BusinessRuleError(`La cita #${id} no existe o ya no está programada`);
  }
}
