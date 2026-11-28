import { TOKEN_HEADER, newToken as sharedNewToken, tokenMatches } from '../../shared/server/access/local-token.js';
import { isOnlineCapCall } from './online-cap-path.js';
import { isApiTarget } from './request-target.js';

export { TOKEN_HEADER };

const LOCAL_HOST = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function deny(res) {
  res.status(403).type('text/plain').send('Forbidden');
}

export const newToken = sharedNewToken;

const tokenOk = (req, token) => tokenMatches(req.headers[TOKEN_HEADER.toLowerCase()], token);

export function createLocalOnlyGuard({ token } = {}) {
  return (req, res, next) => {
    if (isOnlineCapCall(req)) return LOCAL_HOST.test(String(req.headers.host ?? '')) ? next() : deny(res);
    localOnlyGuard(req, res, () => {
      if (token && isApiTarget(req) &&!tokenOk(req, token)) return res.status(401).type('text/plain').send('Unauthorized');
      next();
    });
  };
}

export function localOnlyGuard(req, res, next) {
  const host = req.headers.host;
  if (typeof host !== 'string' || !LOCAL_HOST.test(host)) return deny(res);
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.headers.origin;
  if (origin !== undefined) {
    if (origin.toLowerCase() !== `http://${host.toLowerCase()}`) return deny(res);
  } else {
    const site = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
    if (site === 'cross-site' || site === 'same-site') return deny(res);
  }
  next();
}
