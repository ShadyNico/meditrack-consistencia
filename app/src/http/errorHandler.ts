import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../domain/errors';

const PG_ERRORS: Record<string, { status: number; code: string; message: string }> = {
  '23505': { status: 409, code: 'UNIQUE_VIOLATION', message: 'The record violates a uniqueness constraint' },
  '23503': { status: 409, code: 'FOREIGN_KEY_VIOLATION', message: 'The record references data that does not exist' },
  '23514': { status: 400, code: 'CHECK_VIOLATION', message: 'The value violates a database rule' },
  '23502': { status: 400, code: 'NOT_NULL_VIOLATION', message: 'A required value is missing' },
  '22P02': { status: 400, code: 'INVALID_INPUT', message: 'Invalid data format' },
  '22007': { status: 400, code: 'INVALID_DATETIME', message: 'Invalid date or time' },
  '22008': { status: 400, code: 'INVALID_DATETIME', message: 'Date or time out of range' },
  '40001': { status: 409, code: 'SERIALIZATION_FAILURE', message: 'Concurrency conflict, please retry' },
  '40P01': { status: 409, code: 'DEADLOCK_DETECTED', message: 'Deadlock detected, please retry' },
};

/** Controlled error handling: every failure becomes a clear JSON response. */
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
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON' } });
    return;
  }

  console.error('[UNHANDLED ERROR]', err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' }, trace });
}
