/**
 * @stardust/core - Error Hierarchy
 *
 * A structured set of error classes used throughout the Stardust platform.
 * All errors extend `StardustError` which provides a machine-readable `code`,
 * an HTTP-compatible `statusCode`, and optional structured `details`.
 */

// ---------------------------------------------------------------------------
// Serialised representation
// ---------------------------------------------------------------------------

/** JSON-serialisable shape produced by `StardustError.toJSON()`. */
export interface SerializedError {
  name: string;
  code: string;
  message: string;
  statusCode: number;
  details?: unknown;
  stack?: string;
}

// ---------------------------------------------------------------------------
// Base error
// ---------------------------------------------------------------------------

/**
 * Base class for all Stardust errors.
 *
 * @example
 * ```ts
 * throw new StardustError('Something went wrong', 'GENERAL_ERROR', 500);
 * ```
 */
export class StardustError extends Error {
  /** Machine-readable error code, e.g. `'NOT_FOUND'`. */
  readonly code: string;

  /** HTTP-compatible status code. */
  readonly statusCode: number;

  /** Arbitrary structured detail payload. */
  readonly details?: unknown;

  constructor(
    message: string,
    code = 'STARDUST_ERROR',
    statusCode = 500,
    details?: unknown,
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;

    // Maintain proper stack traces in V8
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  /**
   * Serialise the error to a plain object suitable for JSON responses or logs.
   *
   * @param includeStack - Whether to include the stack trace (default `false`).
   */
  toJSON(includeStack = false): SerializedError {
    const obj: SerializedError = {
      name: this.name,
      code: this.code,
      message: this.message,
      statusCode: this.statusCode,
    };

    if (this.details !== undefined) {
      obj.details = this.details;
    }

    if (includeStack && this.stack) {
      obj.stack = this.stack;
    }

    return obj;
  }

  /** Type guard — returns `true` if `value` is a `StardustError`. */
  static isStardustError(value: unknown): value is StardustError {
    return value instanceof StardustError;
  }

  /**
   * Attempt to wrap any thrown value into a `StardustError`.
   * If the value is already a `StardustError` it is returned as-is.
   */
  static from(value: unknown): StardustError {
    if (value instanceof StardustError) return value;
    if (value instanceof Error) {
      return new InternalError(value.message, { cause: value });
    }
    return new InternalError(String(value));
  }
}

// ---------------------------------------------------------------------------
// HTTP 4xx client errors
// ---------------------------------------------------------------------------

/**
 * Raised when a requested resource cannot be found (HTTP 404).
 *
 * @example
 * ```ts
 * throw new NotFoundError('User', '42');
 * ```
 */
export class NotFoundError extends StardustError {
  constructor(resource: string, id?: string | number, details?: unknown) {
    const msg = id !== undefined
      ? `${resource} with id '${id}' was not found`
      : `${resource} was not found`;
    super(msg, 'NOT_FOUND', 404, details);
  }
}

/**
 * Raised when input data fails validation (HTTP 422).
 *
 * @example
 * ```ts
 * throw new ValidationError('Invalid email address', { field: 'email' });
 * ```
 */
export class ValidationError extends StardustError {
  constructor(message: string, details?: unknown) {
    super(message, 'VALIDATION_ERROR', 422, details);
  }
}

/**
 * Raised when a caller is not authenticated (HTTP 401).
 */
export class UnauthorizedError extends StardustError {
  constructor(message = 'Authentication required', details?: unknown) {
    super(message, 'UNAUTHORIZED', 401, details);
  }
}

/**
 * Raised when a caller does not have permission to perform an action (HTTP 403).
 */
export class ForbiddenError extends StardustError {
  constructor(message = 'Access denied', details?: unknown) {
    super(message, 'FORBIDDEN', 403, details);
  }
}

/**
 * Raised when a resource already exists and cannot be duplicated (HTTP 409).
 *
 * @example
 * ```ts
 * throw new ConflictError('User', 'email', 'alice@example.com');
 * ```
 */
export class ConflictError extends StardustError {
  constructor(resource: string, field?: string, value?: unknown, details?: unknown) {
    const msg = field !== undefined
      ? `${resource} with ${field} '${String(value)}' already exists`
      : `${resource} already exists`;
    super(msg, 'CONFLICT', 409, details);
  }
}

/**
 * Raised when an operation exceeds a time limit (HTTP 408).
 *
 * @example
 * ```ts
 * throw new TimeoutError('database query', 5000);
 * ```
 */
export class TimeoutError extends StardustError {
  constructor(operation: string, timeoutMs?: number, details?: unknown) {
    const msg = timeoutMs !== undefined
      ? `Operation '${operation}' timed out after ${timeoutMs}ms`
      : `Operation '${operation}' timed out`;
    super(msg, 'TIMEOUT', 408, details);
  }
}

// ---------------------------------------------------------------------------
// HTTP 5xx server errors
// ---------------------------------------------------------------------------

/**
 * Generic internal server error (HTTP 500).
 */
export class InternalError extends StardustError {
  constructor(message = 'An internal error occurred', details?: unknown) {
    super(message, 'INTERNAL_ERROR', 500, details);
  }
}

// ---------------------------------------------------------------------------
// Domain-specific errors
// ---------------------------------------------------------------------------

/**
 * Raised for configuration-related failures.
 */
export class ConfigError extends StardustError {
  constructor(message: string, details?: unknown) {
    super(message, 'CONFIG_ERROR', 500, details);
  }
}

/**
 * Raised for dependency-injection container failures.
 */
export class ContainerError extends StardustError {
  constructor(message: string, details?: unknown) {
    super(message, 'CONTAINER_ERROR', 500, details);
  }
}

/**
 * Raised when a circular dependency is detected in the container.
 */
export class CircularDependencyError extends ContainerError {
  readonly chain: string[];

  constructor(chain: string[]) {
    super(
      `Circular dependency detected: ${chain.join(' → ')}`,
      { chain },
    );
    this.chain = chain;
    this.name = 'CircularDependencyError';
  }
}

/**
 * Raised during lifecycle phase transitions.
 */
export class LifecycleError extends StardustError {
  constructor(message: string, details?: unknown) {
    super(message, 'LIFECYCLE_ERROR', 500, details);
  }
}

/**
 * Raised when a module cannot be loaded or resolved.
 */
export class ModuleError extends StardustError {
  constructor(message: string, details?: unknown) {
    super(message, 'MODULE_ERROR', 500, details);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Re-hydrate a plain `SerializedError` object back into a `StardustError`.
 * Useful when deserialising errors from JSON API responses.
 */
export function deserializeError(raw: SerializedError): StardustError {
  const err = new StardustError(raw.message, raw.code, raw.statusCode, raw.details);
  err.name = raw.name;
  return err;
}
