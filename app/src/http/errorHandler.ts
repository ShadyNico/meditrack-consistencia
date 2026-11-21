import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../domain/errors';

const PG_ERRORS: Record<string, { status: number; code: string; message: string }> = {
  '23505': { status: 409, code: 'UNIQUE_VIOLATION', message: 'El registro viola una restricción de unicidad' },
  '23503': { status: 409, code: 'FOREIGN_KEY_VIOLATION', message: 'El registro referencia datos inexistentes' },
  '23514': { status: 400, code: 'CHECK_VIOLATION', message: 'El dato viola una regla de la base de datos' },
  '23502': { status: 400, code: 'NOT_NULL_VIOLATION', message: 'Falta un dato obligatorio' },
  '22P02': { status: 400, code: 'INVALID_INPUT', message: 'Formato de dato inválido' },
  '22007': { status: 400, code: 'INVALID_DATETIME', message: 'Fecha u hora inválida' },
  '22008': { status: 400, code: 'INVALID_DATETIME', message: 'Fecha u hora fuera de rango' },
  '40001': { status: 409, code: 'SERIALIZATION_FAILURE', message: 'Conflicto de concurrencia, reintente' },
  '40P01': { status: 409, code: 'DEADLOCK_DETECTED', message: 'Interbloqueo detectado, reintente' },
};

/** Manejo controlado de errores: toda falla se traduce a una respuesta JSON clara. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  const trace = (err as { trace?: unknown }).trace;

  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details }, trace });
    return;
  }

  const pgErr = err as { code?: string; constraint?: string; detail?: string; message?: string };
  const mapped = pgErr.code ? PG_ERRORS[pgErr.code] : undefined;
  if (mapped) {
    res.status(mapped.status).json({
      error: {
        code: mapped.code,
        message: `${mapped.message}${pgErr.constraint ? ` (${pgErr.constraint})` : ''}`,
        details: pgErr.detail ?? pgErr.message,
      },
      trace,
    });
    return;
  }

  if ((err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'El cuerpo de la solicitud no es JSON válido' } });
    return;
  }

  console.error('[ERROR no controlado]', err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor' }, trace });
}
