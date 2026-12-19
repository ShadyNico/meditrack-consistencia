import type { QueryResult, QueryResultRow } from 'pg';

/**
 * Any object able to run SQL: the Pool (autocommit) or a client
 * inside a transaction. Repositories receive this contract, so they
 * work the same way inside or outside a transaction.
 */
export interface Queryable {
  query<R extends QueryResultRow = any>(text: string, values?: unknown[]): Promise<QueryResult<R>>;
}

export interface TraceStep {
  at: string;
  tx: string;
  step: string;
}

/** Context received by the work that runs inside a transaction. */
export interface TxContext {
  readonly db: Queryable;
  readonly id: string;
  log(step: string): void;
}

/** "Unit of work" abstraction: BEGIN → work → COMMIT | ROLLBACK. */
export interface TransactionRunner {
  run<T>(label: string, work: (tx: TxContext) => Promise<T>): Promise<{ result: T; trace: TraceStep[] }>;
}
