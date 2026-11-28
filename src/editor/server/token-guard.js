import { createLocalToken, hintResponse } from '../../shared/server/access/local-token.js';
import { createI18n, uiLangOfHeaders } from '../../shared/core/i18n.js';
import { isOnlineCapCall } from './online-cap-path.js';

export function createTokenGuard({ token }) {
  const gate = createLocalToken({ token, browser: true });
  return (req, res, next) => {
    if (isOnlineCapCall(req)) return next();
    const r = gate.check(req.method, req.originalUrl, req.headers, req.socket?.localPort);
    if (!r) return next();
    if (r.redirect) {
      return res.status(302).set({ Location: r.redirect, 'Set-Cookie': r.setCookie, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }).end();
    }
    if (r.page) {
      const page = hintResponse(req.headers);
      return res.status(page.status).set(page.headers).send(page.body);
    }
    const { t } = createI18n(uiLangOfHeaders((h) => req.get(h)));
    return res.status(r.status).set('Cache-Control', 'no-store').json({ error: t(r.text), code: r.code });
  };
}
