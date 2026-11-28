export class ConvertError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ConvertError';
    this.code = code;
    this.details = details;
  }
}
