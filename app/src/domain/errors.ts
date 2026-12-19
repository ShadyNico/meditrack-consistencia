// Hierarchy of controlled errors. Each error knows its HTTP status,
// so controllers do not need to know the business rules.

export class AppError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 400, 'VALIDATION_ERROR', details);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(message, 404, 'NOT_FOUND');
  }
}

export class BusinessRuleError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 409, 'BUSINESS_RULE_VIOLATION', details);
  }
}

export class InsufficientStockError extends AppError {
  constructor(medicineName: string, requested: number, available: number) {
    super(
      `Insufficient stock of "${medicineName}": requested ${requested}, available ${available}`,
      409,
      'INSUFFICIENT_STOCK',
      { medicineName, requested, available },
    );
  }
}

export class UnauthenticatedError extends AppError {
  constructor(message = 'Unauthenticated user: send a valid Bearer access token.') {
    super(message, 401, 'UNAUTHENTICATED');
  }
}

export class AccessDeniedError extends AppError {
  constructor(message: string) {
    super(message, 403, 'ACCESS_DENIED');
  }
}

export class SimulatedFailureError extends AppError {
  constructor(message = 'SIMULATED ERROR halfway through the transaction (atomicity demo)') {
    super(message, 500, 'SIMULATED_FAILURE');
  }
}

export class ExternalServiceError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 502, 'EXTERNAL_SERVICE_ERROR', details);
  }
}

export class CircuitOpenError extends AppError {
  constructor(circuitName: string, retryInMs: number) {
    super(
      `Circuit Breaker "${circuitName}" OPEN: the call was rejected without contacting the external service (retry in ${Math.ceil(retryInMs / 1000)} s)`,
      503,
      'CIRCUIT_OPEN',
      { retryInMs },
    );
  }
}
