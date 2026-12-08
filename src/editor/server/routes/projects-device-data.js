import { handle } from './kit.js';
import { uiLangOfHeaders } from '../../../shared/core/i18n.js';
import { dptLang } from '../../../shared/core/dpt.js';
import { createSupersede, deviceKey, sendSuperseded } from './state-supersede.js';
import { N_ } from '../../../shared/core/i18n.js';
import { jobOut, jobRoutes } from './jobs.js';

export function deviceDataRoutes({ app, json, P, projects, startOut, appCheckJobs, appChangeJobs }) {
  app.get(`${P}/:prj/dpts`, handle((req, res) => res.json(projects.listDpts(req.params.prj, { lang: dptLang(uiLangOfHeaders((h) => req.get(h))) }))));

  app.get(`${P}/:prj/devices/:dev/state`, handle((req, res) => res.json(projects.getDeviceState(req.params.prj, req.params.dev) ?? {})));
  app.get(`${P}/:prj/devices/:dev/ko-tree`, handle((req, res) => {
    const tree = projects.getDeviceKoTree(req.params.prj, req.params.dev, { lang: typeof req.query.lang === 'string' ? req.query.lang : undefined });
    if (!tree) return res.status(404).json({ code: 'noKoTree' });
    res.json(tree);
  }));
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

  app.post(`${P}/:prj/devices/:dev/duplicate`, json, handle((req, res) => res.status(201).json(projects.duplicateDevice(req.params.prj, req.params.dev, { space: req.body?.space, links: req.body?.links === true, line: req.body?.line, segment: req.body?.segment }))));

  const langOf = (req) => (typeof req.query.lang === 'string' ? req.query.lang : undefined);
  const sameDevice = (job, req) => job.prj === req.params.prj && job.dev === req.params.dev;
  app.post(`${P}/:prj/devices/:dev/application/check`, json, handle(async (req, res) => {
    res.json(await projects.checkApplication(req.params.prj, req.params.dev, req.body ?? {}, { t: req.t, lang: langOf(req), calcLang: req.uiLang }));
  }));
  if (appCheckJobs) {
    app.post(`${P}/:prj/devices/:dev/application/check/jobs`, json, handle((req, res) => {
      const { prj, dev } = req.params;
      const body = req.body ?? {};
      const opts = { t: req.t, lang: langOf(req), calcLang: req.uiLang };
      const job = (startOut ?? ((jobs, fn) => jobs.start(fn)))(appCheckJobs, ({ progress, signal }) => projects.checkApplication(prj, dev, body, { ...opts, progress, signal }));
      Object.assign(job, { prj, dev });
      res.status(202).set('Cache-Control', 'no-store').json(appCheckJobs.view(job));
    }));
    jobRoutes(app, { path: `${P}/:prj/devices/:dev/application/check/jobs`, jobs: appCheckJobs, match: sameDevice });
  }
  if (appChangeJobs) {
    const changeOut = jobOut(appChangeJobs);
    app.post(`${P}/:prj/devices/:dev/application/jobs`, json, handle(async (req, res) => {
      const { prj, dev } = req.params;
      const body = req.body ?? {};
      const opts = { t: req.t, lang: langOf(req) };
      const job = appChangeJobs.start(({ progress }) => { progress({ step: 'apply', cancellable: false }); return projects.changeWithTicket(prj, dev, { ticket: body.ticket, variant: body.variant }, opts); });
      Object.assign(job, { prj, dev, cancellable: false });
      await job.settled;
      res.set('Cache-Control', 'no-store').json(changeOut(req, job));
    }));
    jobRoutes(app, { path: `${P}/:prj/devices/:dev/application/jobs`, jobs: appChangeJobs, match: sameDevice, cancel: false, busy: N_('Die Applikation wird bereits gewechselt – Abbrechen ist nicht möglich.') });
  }
}
