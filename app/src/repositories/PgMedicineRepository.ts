import type { Queryable } from '../contracts/database';
import type { MedicineCatalog, MedicineStock } from '../contracts/repositories';
import type { Medicine } from '../domain/types';

const COLUMNS = `medicine_id AS "medicineId", name, unit_price AS "unitPrice",
  stock_quantity AS "stockQuantity", is_discontinued AS "isDiscontinued"`;

export class PgMedicineRepository implements MedicineCatalog, MedicineStock {
  async findAll(db: Queryable): Promise<Medicine[]> {
    const { rows } = await db.query<Medicine>(`SELECT ${COLUMNS} FROM medicines ORDER BY medicine_id`);
    return rows;
  }

  async findById(db: Queryable, id: number): Promise<Medicine | null> {
    const { rows } = await db.query<Medicine>(`SELECT ${COLUMNS} FROM medicines WHERE medicine_id = $1`, [id]);
    return rows[0] ?? null;
  }

  /**
   * Atomic conditional decrement: the UPDATE takes a row lock and only
   * modifies the row if there is enough stock. If another transaction went first,
   * PostgreSQL re-evaluates the WHERE condition on the committed version.
   */
  async decrementStock(db: Queryable, medicineId: number, quantity: number): Promise<Medicine | null> {
    const { rows } = await db.query<Medicine>(
      `UPDATE medicines
          SET stock_quantity = stock_quantity - $2
        WHERE medicine_id = $1 AND stock_quantity >= $2 AND NOT is_discontinued
        RETURNING ${COLUMNS}`,
      [medicineId, quantity],
    );
    return rows[0] ?? null;
  }

  async setStock(db: Queryable, medicineId: number, stock: number): Promise<Medicine | null> {
    const { rows } = await db.query<Medicine>(
      `UPDATE medicines SET stock_quantity = $2 WHERE medicine_id = $1 RETURNING ${COLUMNS}`,
      [medicineId, stock],
    );
    return rows[0] ?? null;
  }
}
