import { N_ } from '../../core/i18n.js';

export class KnxprodSignError extends Error {
  constructor(code, text, params = null) {
    super(params ? text.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? '')) : text);
    this.name = 'KnxprodSignError';
    this.code = code;
    this.text = text;
    this.params = params;
  }
}

export function createKnxprodSigner() {
  return {
    status: async () => ({ available: false, reason: 'unavailable' }),
    sign: async () => { throw new KnxprodSignError('unavailable', N_('Das Signieren ist auf diesem System nicht verfügbar')); },
  };
}
