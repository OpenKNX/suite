import express from 'express';
import { MCP_TOKEN_PATH, MCP_TOKEN_ID_PATH, MCP_ACCESS_PATH, MCP_TOKEN_ROUTES, MCP_TOKEN_HEADERS, mcpTokenRefusal, mcpTokenFailure } from '../../../shared/server/mcp/token-http.js';

export function mcpTokenRoutes(app, store) {
  app.use([MCP_TOKEN_PATH, MCP_ACCESS_PATH], (req, res, next) => {
    res.set(MCP_TOKEN_HEADERS);
    const no = mcpTokenRefusal(req.headers);
    if (no) return res.status(no.status).json(no.body);
    return next();
  });
  const json = express.json({ limit: '64kb', type: 'application/json' });
  for (const r of MCP_TOKEN_ROUTES) {
    app[r.method.toLowerCase()](r.path, json, (req, res) => {
      try { res.status(r.status).json(r.run(store, { id: req.params.id, body: req.body })); } catch (e) {
        const f = mcpTokenFailure(e, req.t);
        res.status(f.status).json(f.body);
      }
    });
  }
  for (const path of [MCP_TOKEN_PATH, MCP_TOKEN_ID_PATH, MCP_ACCESS_PATH]) {
    const allow = MCP_TOKEN_ROUTES.filter((r) => r.path === path).map((r) => r.method).join(', ');
    app.all(path, (req, res) => res.status(405).set('Allow', allow).json({ error: req.t('Methode nicht erlaubt') }));
  }
}
