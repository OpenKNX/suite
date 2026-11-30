import { handle } from './kit.js';
import { uiLangOfHeaders } from '../../../shared/core/i18n.js';
import { dptLang } from '../../../shared/core/dpt.js';
import { createSupersede, deviceKey, sendSuperseded } from './state-supersede.js';

export function deviceDataRoutes({ app, json, P, projects }) {
  app.get(`${P}/:prj/dpts`, handle((req, res) => res.json(projects.listDpts(req.params.prj, { lang: dptLang(uiLangOfHeaders((h) => req.get(h))) }))));

  app.get(`${P}/:prj/devices/:dev/state`, handle((req, res) => res.json(projects.getDeviceState(req.params.prj, req.params.dev) ?? {})));
  const late = createSupersede();
  app.put(`${P}/:prj/devices/:dev/state`, json, handle((req, res) => {
    const key = deviceKey(req.params.prj, req.params.dev);
    if (late.isLate(key, req)) return sendSuperseded(req, res);
    const body = req.body ?? {};
    const plain = typeof body === 'object' && !Array.isArray(body);
    const { unlink, ...state } = plain ? body : {};
    const saved = projects.putDeviceState(req.params.prj, req.params.dev, plain ? state : body, { appId: typeof req.query.appId === 'string' ? req.query.appId : undefined, base: req.get('X-OpenKNX-Base') ?? undefined, unlink });
    late.retire(key, req);
    res.json({ savedAt: saved.savedAt, ...(saved.changedAt ? { changedAt: saved.changedAt } : {}), loaded: saved.loaded, ...(unlink !== undefined ? { links: saved.links, removed: saved.removed } : {}) });
  }));

  app.post(`${P}/:prj/devices/:dev/reconstruct`, json, handle(async (req, res) => res.json(await projects.reconstructDeviceCalc(req.params.prj, req.params.dev, req.body ?? {}, { t: req.t, lang: req.uiLang }))));

  app.post(`${P}/:prj/devices/:dev/duplicate`, json, handle((req, res) => res.status(201).json(projects.duplicateDevice(req.params.prj, req.params.dev, { space: req.body?.space, links: req.body?.links === true, line: req.body?.line }))));

  app.post(`${P}/:prj/devices/:dev/application/preview`, json, handle(async (req, res) => {
    res.json(await projects.previewApplicationCalc(req.params.prj, req.params.dev, req.body ?? {}, { t: req.t, lang: typeof req.query.lang === 'string' ? req.query.lang : undefined, calcLang: req.uiLang }));
  }));
  app.post(`${P}/:prj/devices/:dev/application`, json, handle(async (req, res) => {
    res.json(await projects.changeApplicationCalc(req.params.prj, req.params.dev, req.body ?? {}, { t: req.t, lang: typeof req.query.lang === 'string' ? req.query.lang : undefined, calcLang: req.uiLang }));
  }));
}
