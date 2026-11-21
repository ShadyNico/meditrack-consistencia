import type { Queryable } from '../contracts/database';
import type { DoctorReader, MedicineCatalog, MedicineStock, PrescriptionReader } from '../contracts/repositories';
import { NotFoundError, ValidationError } from '../domain/errors';

/** Consultas de apoyo: médicos, medicamentos y recetas. */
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
    if (!Number.isInteger(stock) || stock < 0) throw new ValidationError('El stock debe ser un entero >= 0');
    const m = await this.medicines.setStock(this.db, medicineId, stock);
    if (!m) throw new NotFoundError(`Medicamento #${medicineId} no existe`);
    return m;
  }

  listPrescriptions(limit = 30) {
    return this.prescriptions.findRecent(this.db, limit);
  }

  async getPrescription(id: number) {
    const p = await this.prescriptions.findById(this.db, id);
    if (!p) throw new NotFoundError(`Receta #${id} no existe`);
    return p;
  }
}
