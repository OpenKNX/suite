import { createAccess, parseAllowedHosts } from '../bridge/server-access.mjs';

export { createLocalToken, hintResponse, consoleUrl, newToken, TOKEN_HEADER, resolveBrowserToken } from '../bridge/server-access.mjs';

export const PASSWORD_ENV = 'OPENKNX_VIRTUAL_PASSWORD';
export const ALLOWED_HOSTS_ENV = 'OPENKNX_VIRTUAL_ALLOWED_HOSTS';

export function passwordFromEnv(env = process.env) {
  const p = env[PASSWORD_ENV];
  return typeof p === 'string' && p !== '' ? p : '';
}

export const allowedHostsFromEnv = (env = process.env) => parseAllowedHosts(env[ALLOWED_HOSTS_ENV]);

export function createVirtualAccess({ password = '', allowedHosts = allowedHostsFromEnv(), now, trustProxy = false, ownPort, gatewaySecret = '' } = {}) {
  const access = createAccess({ password, allowedHosts, now, trustProxy, ownPort, gatewaySecret });
  const pathOf = (url) => (/^\/api(?:[?#]|$)/.test(url) ? `/api/${url.slice(4)}` : url);
  return { required: access.required, check: (req) => access.check(req.method, pathOf(String(req.url ?? '/')), req.headers, req.socket?.remoteAddress) };
}
