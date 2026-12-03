/** Error with an HTTP status and a stable code the client can act on. */
export class AppError extends Error {
  constructor(code, message, { status = 500, retryable = false, details } = {}) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.details = details;
  }
}
