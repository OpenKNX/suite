import crypto from 'node:crypto';
import { handle, windowOf, pageOf } from './kit.js';
import { StoreError } from '../store/projects.js';

export function sessionRoutes({ app, json, P, projects, historyBusy }) {
  const keyOf = (win) => crypto.createHash('sha256').update(String(win)).digest('hex').slice(0, 16);
  app.post(`${P}/:prj/edit-session`, json, handle((req, res) => {
    const prj = req.params.prj;
    const r = projects.acquireEdit(prj, windowOf(req), { takeover: req.body?.takeover === true, page: pageOf(req) });
    if (r.takenFrom) app.locals.events?.send('editLock', { prj, reason: 'takenOver', from: keyOf(r.takenFrom) });
    res.set('Cache-Control', 'no-store').json({ holder: true, since: r.since, boot: app.locals.boot, key: keyOf(windowOf(req)) });
  }));
  app.post(`${P}/:prj/edit-session/heartbeat`, handle((req, res) => {
    projects.heartbeatEdit(req.params.prj, windowOf(req), pageOf(req));
    res.set('Cache-Control', 'no-store').json({ holder: true, boot: app.locals.boot, key: keyOf(windowOf(req)) });
  }));
  app.post(`${P}/:prj/edit-session/release`, json, handle((req, res) => res.json(projects.releaseEdit(req.params.prj, windowOf(req), pageOf(req), { close: req.body?.close === true }))));

  const stepOfBody = (req) => (typeof req.body?.step === 'string' ? req.body.step : undefined);
  app.get(`${P}/:prj/history`, handle((req, res) => {
    projects.guardEdit(req.params.prj, windowOf(req));
    res.set('Cache-Control', 'no-store').json(projects.historyList(req.params.prj, windowOf(req)));
  }));
  for (const [name, fn] of [['undo', 'historyUndo'], ['redo', 'historyRedo']]) {
    app.post(`${P}/:prj/history/${name}`, json, handle((req, res) => {
      const step = stepOfBody(req);
      if (step === undefined) throw new StoreError(400, 'Der Schritt fehlt.', { code: 'stepRequired' });
      res.set('Cache-Control', 'no-store').json(projects[fn](req.params.prj, windowOf(req), step, { busy: historyBusy }));
    }));
  }
  app.post(`${P}/:prj/history/goto`, json, handle((req, res) => {
    const step = req.body?.step === null ? null : stepOfBody(req);
    if (step === undefined) throw new StoreError(400, 'Der Schritt fehlt.', { code: 'stepRequired' });
    res.set('Cache-Control', 'no-store').json(projects.historyGoto(req.params.prj, windowOf(req), step, { busy: historyBusy }));
  }));
  app.get(`${P}/:prj/edit-session`, handle((req, res) => {
    const h = projects.editHolder(req.params.prj);
    const win = windowOf(req);
    res.set('Cache-Control', 'no-store').json({ busy: !!h && h.win !== win, mine: !!h && !!win && h.win === win });
  }));
}
