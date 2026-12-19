import type { Queryable } from '../contracts/database';
import type { DoctorReader, MedicineCatalog, MedicineStock, PrescriptionReader } from '../contracts/repositories';
import { NotFoundError, ValidationError } from '../domain/errors';

/** Supporting queries: doctors, medicines and prescriptions. */
export class CatalogService {
  constructor(
    private readonly db: Queryable,
    private readonly doctors: DoctorReader,
    private readonly medicines: MedicineCatalog & MedicineStock,
    private readonly prescriptions: PrescriptionReader,
  ) {}

  listDoctors() {
    return this.doctors.findAll(this.db);
  }

  listMedicines() {
    return this.medicines.findAll(this.db);
  }

  async setStock(medicineId: number, stock: number) {
    if (!Number.isInteger(stock) || stock < 0) throw new ValidationError('Stock must be an integer >= 0');
    const m = await this.medicines.setStock(this.db, medicineId, stock);
    if (!m) throw new NotFoundError(`Medicine #${medicineId} does not exist`);
    return m;
  }

  listPrescriptions(limit = 30) {
    return this.prescriptions.findRecent(this.db, limit);
  }

  async getPrescription(id: number) {
    const p = await this.prescriptions.findById(this.db, id);
    if (!p) throw new NotFoundError(`Prescription #${id} does not exist`);
    return p;
  }
}
