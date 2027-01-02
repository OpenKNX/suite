import express from 'express';
import { SETTINGS_BACKUP_BODY_LIMIT, SETTINGS_BACKUP_PATH, settingsBackupSub, flatFailure, bodyError } from '../../shared/server/settings-backup/http.js';
import { fromNetwork } from '../../shared/server/access/gateway.js';
import { sendError } from './routes/kit.js';

export function settingsBackupRoutes(app, { http }) {
  const json = express.json({ limit: SETTINGS_BACKUP_BODY_LIMIT, type: 'application/json' });
  app.all([SETTINGS_BACKUP_PATH, `${SETTINGS_BACKUP_PATH}/:sub`], json, async (req, res, next) => {
    const sub = settingsBackupSub(req.path);
    if (sub === null) return next();
    try {
      const r = await http.handle({ method: req.method, sub, headers: req.headers, network: app.locals.behindGateway && fromNetwork(req.headers), body: async () => { if (!req.is('application/json')) throw bodyError('contentType'); return req.body; } });
      return res.status(r.status).set(r.headers).json(r.error ? flatFailure(r.error, req.t) : r.body);
    } catch (e) { return sendError(req, res, e); }
  });
}
