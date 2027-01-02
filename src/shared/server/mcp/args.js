import { ToolError } from './protocol.js';

export const schema = (properties, required = []) => ({ type: 'object', properties, ...(required.length && { required }), additionalProperties: false });

const argName = (k) => JSON.stringify(String(k).slice(0, 60));
export function checkArgs(def, args) {
  const props = def.inputSchema.properties;
  for (const k of Object.keys(args)) if (!Object.hasOwn(props, k)) throw new ToolError(`Invalid arguments: unknown argument ${argName(k)}. Allowed: ${Object.keys(props).join(', ')}.`);
  for (const k of def.inputSchema.required ?? []) if (args[k] === undefined) throw new ToolError(`Invalid arguments: "${k}" is required.`);
  for (const [k, v] of Object.entries(args)) {
    const p = props[k];
    const bad = (p.type === 'string' && (typeof v !== 'string' || v.length > (p.maxLength ?? 1000) || v.length < (p.minLength ?? 0) || (p.pattern && !new RegExp(p.pattern).test(v))))
      || (p.type === 'boolean' && typeof v !== 'boolean')
      || (p.type === 'integer' && (!Number.isInteger(v) || v < p.minimum || v > p.maximum));
    if (bad) throw new ToolError(`Invalid arguments: "${k}" has an invalid value${p.description ? ` (${p.description})` : ''}.`);
  }
}
