export const tool = (name, label, title, description, inputSchema, annotations, source) => ({
  def: { name, label, title, description, inputSchema, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true, ...annotations }, queue: 'action' }, source,
});
export const READS = { readOnlyHint: true, idempotentHint: true };
export const fromMemory = (t) => ({ ...t, def: { ...t.def, queue: 'read' } });
