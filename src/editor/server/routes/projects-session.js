import crypto from 'node:crypto';
import express from 'express';
import { handle, sendError, windowOf, pageOf } from './kit.js';
import { StoreError } from '../store/projects.js';

export const windowKeyOf = (win) => crypto.createHash('sha256').update(String(win)).digest('hex').slice(0, 16);

export function sessionRoutes({ app, json, P, projects, historyBusy }) {
  const keyOf = windowKeyOf;
  const assistantOf = (prj) => { const l = projects.leaseOf(prj); return l ? { tokenName: l.tokenName ?? null, reason: l.reason ?? '', since: l.since } : null; };
  app.post(`${P}/:prj/edit-session`, json, handle((req, res) => {
    const prj = req.params.prj;
    const r = projects.acquireEdit(prj, windowOf(req), { takeover: req.body?.takeover === true, page: pageOf(req) });
    if (r.takenFrom) {
      app.locals.events?.send('editLock', { prj, reason: 'takenOver', from: keyOf(r.takenFrom) });
      app.locals.programQueue?.takeover(prj);
    }
    res.set('Cache-Control', 'no-store').json({ holder: true, since: r.since, boot: app.locals.boot, key: keyOf(windowOf(req)), ...(projects.leaseOf(prj) && { assistant: assistantOf(prj) }) });
  }));
  const beat = (req, res, next) => {
    try { projects.heartbeatEdit(req.params.prj, windowOf(req), pageOf(req)); } catch (e) { return sendError(req, res, e); }
    next();
  };
  const beatJson = express.json({ limit: '1kb', type: 'application/json' });
  const lenient = (req, res, next) => beatJson(req, res, (e) => { if (e) req.body = undefined; next(); });
  app.post(`${P}/:prj/edit-session/heartbeat`, beat, lenient, handle((req, res) => {
    if (projects.editHolder(req.params.prj)?.win === windowOf(req)) projects.keepTemplate(req.params.prj, req.body?.device);
    res.set('Cache-Control', 'no-store').json({ holder: true, boot: app.locals.boot, key: keyOf(windowOf(req)), ...(projects.leaseOf(req.params.prj) && { assistant: assistantOf(req.params.prj) }) });
  }));
  app.post(`${P}/:prj/edit-session/release`, json, handle((req, res) => {
    const close = req.body?.close === true;
    if (close) { const busy = projects.appChangeLockError?.(req.params.prj); if (busy) throw busy; }
    res.json(projects.releaseEdit(req.params.prj, windowOf(req), pageOf(req), { close, gone: req.body?.gone === true }));
  }));
  projects.connectHandover({
    blocked: (prj) => (app.locals.writesRunning?.(prj) ?? 0) > 0 || !!(app.locals.exportLock?.active(prj) || projects.workLockError?.(prj) || projects.appChangeLockError?.(prj) || projects.lockState(prj).locked),
    vacant: (prj, win) => app.locals.events?.send('editLock', { prj, reason: 'vacant', to: keyOf(win) }),
  });
  app.post(`${P}/:prj/edit-session/reader`, json, handle((req, res) => {
    const r = projects.joinEdit(req.params.prj, windowOf(req), pageOf(req));
    res.set('Cache-Control', 'no-store').json({ ...r, ...(r.holder && { boot: app.locals.boot }), key: keyOf(windowOf(req)) });
  }));

  app.post(`${P}/:prj/edit-session/assistant/ready`, json, handle((req, res) => {
    res.json({ accepted: app.locals.mcpLease?.ready(req.params.prj, windowOf(req), req.body?.request) === true });
  }));

  const stepOfBody = (req) => (typeof req.body?.step === 'string' ? req.body.step : undefined);
  app.get(`${P}/:prj/history`, handle((req, res) => {
    projects.guardEdit(req.params.prj, windowOf(req), { read: true });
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
  const stateOf = (prj) => {
    if (!projects.isOpen(prj)) return null;
    try { return projects.liveId(prj); } catch { return null; }
  };
  app.get(`${P}/:prj/edit-session`, handle((req, res) => {
    const h = projects.editHolder(req.params.prj);
    const win = windowOf(req);
    const state = stateOf(req.params.prj);
    res.set('Cache-Control', 'no-store').json({ busy: !!projects.leaseOf(req.params.prj) || (!!h && h.win !== win), mine: !!h && !!win && h.win === win, ...(state && { state }), ...(projects.leaseOf(req.params.prj) && { assistant: assistantOf(req.params.prj) }) });
  }));
}
