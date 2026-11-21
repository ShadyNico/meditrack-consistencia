import type { QueryResult, QueryResultRow } from 'pg';

/**
 * Cualquier objeto capaz de ejecutar SQL: el Pool (autocommit) o un
 * cliente dentro de una transacción. Los repositorios reciben este
 * contrato, por eso funcionan igual dentro o fuera de una transacción.
 */
export interface Queryable {
  query<R extends QueryResultRow = any>(text: string, values?: unknown[]): Promise<QueryResult<R>>;
}

export interface TraceStep {
  at: string;
  tx: string;
  step: string;
}

/** Contexto que recibe el trabajo ejecutado dentro de una transacción. */
export interface TxContext {
  readonly db: Queryable;
  readonly id: string;
  log(step: string): void;
}

/** Abstracción de "unidad de trabajo": BEGIN → trabajo → COMMIT | ROLLBACK. */
export interface TransactionRunner {
  run<T>(label: string, work: (tx: TxContext) => Promise<T>): Promise<{ result: T; trace: TraceStep[] }>;
}
