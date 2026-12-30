
export const SPLASH_STYLE_HASH = 'sha256-37sxwO7ZNlaGPVBtb7GTuvErV4/TX7s72MEF93O94qY=';

const VORGABE = [
  ['default-src', ["'none'"]],
  ['script-src', ["'self'"]],
  ['worker-src', ["'none'"]],
  ['connect-src', ["'self'"]],
  ['style-src', ["'self'", `'${SPLASH_STYLE_HASH}'`]],
  ['img-src', ["'self'", 'blob:', 'data:']],
  ['font-src', ["'self'"]],
  ['manifest-src', ["'self'"]],
  ['base-uri', ["'none'"]],
  ['form-action', ["'none'"]],
];

const SANDBOX = { eval: true, worker: ['data:'] };
const STATISCH = { eval: true, worker: ["'self'", 'data:'], meta: true };
const ABWEICHUNGEN = {
  default: {},
  devices: {},
  editor: { ...SANDBOX, onlineEndpoint: true },
  virtual: { ...SANDBOX },
  viewer: STATISCH,
  styleguide: STATISCH,
};

const ONLINE_ENDPOINT = /^https?:\/\/[a-z0-9.\-[\]:]+\/[A-Za-z0-9/_.-]*$/i;

export function pageCsp(variant, opts = {}) {
  if (!Object.hasOwn(ABWEICHUNGEN, variant)) throw new Error(`pageCsp: unbekannte Variante ${variant}`);
  const a = ABWEICHUNGEN[variant];
  const parts = VORGABE.map(([k, v]) => {
    if (k === 'script-src' && a.eval) return [k, [...v, "'unsafe-eval'"]];
    if (k === 'worker-src' && a.worker) return [k, a.worker];
    if (k === 'connect-src' && a.onlineEndpoint && typeof opts.onlineEndpoint === 'string' && ONLINE_ENDPOINT.test(opts.onlineEndpoint)) return [k, [...v, opts.onlineEndpoint]];
    return [k, v];
  });
  if (!a.meta) parts.push(['frame-ancestors', ["'none'"]]);
  return parts.map(([k, v]) => `${k} ${v.join(' ')}`).join('; ');
}
