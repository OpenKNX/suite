export function mcpLogRoutes(app, { events, mcpLog, noMcp }) {
  mcpLog.on((ev) => events.send('mcp-log', ev.kind === 'removed' ? { removed: ev.ids } : { entry: ev.entry }));
  app.get('/api/mcp-log', noMcp, (req, res) => res.json({ entries: mcpLog.list() }));
}
