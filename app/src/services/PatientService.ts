import type { Queryable } from '../contracts/database';
import type { PatientReader, PatientWriter } from '../contracts/repositories';
import { NotFoundError } from '../domain/errors';
import type { Patient } from '../domain/types';
import { PatientValidator } from './validation';

/** Patients CRUD (main entity). Logical deletion: is_active = false. */
export class PatientService {
  constructor(
    private readonly db: Queryable,
    private readonly reader: PatientReader,
    private readonly writer: PatientWriter,
    private readonly validator: PatientValidator,
  ) {}

  list(includeInactive: boolean): Promise<Patient[]> {
    return this.reader.findAll(this.db, { includeInactive });
  }

  async get(id: number): Promise<Patient> {
    const patient = await this.reader.findById(this.db, id);
    if (!patient) throw new NotFoundError(`Patient #${id} does not exist`);
    return patient;
  }

  create(body: Record<string, unknown>): Promise<Patient> {
    return this.writer.create(this.db, this.validator.validate(body));
  }

  async update(id: number, body: Record<string, unknown>): Promise<Patient> {
    const updated = await this.writer.update(this.db, id, this.validator.validate(body));
    if (!updated) throw new NotFoundError(`Patient #${id} does not exist`);
    return updated;
  }

  async deactivate(id: number): Promise<Patient> {
    const p = await this.writer.setActive(this.db, id, false);
    if (!p) throw new NotFoundError(`Patient #${id} does not exist`);
    return p;
  }

  async reactivate(id: number): Promise<Patient> {
    const p = await this.writer.setActive(this.db, id, true);
    if (!p) throw new NotFoundError(`Patient #${id} does not exist`);
    return p;
  }
}
