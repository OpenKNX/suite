import { McpError, INVALID_PARAMS, assertToken } from '../../bridge/server-mcp.mjs';
import { mcpTitledTools, mcpTitleLang, createI18n, DICTS } from '../../bridge/editor-core.mjs';
import { VIRTUAL_ACTIONS } from './actions.mjs';
import virtualEn from '../../i18n/en/virtual.js';
import { changeGate } from '../../plant/change-gate.mjs';
import { createMcpPolicy } from './policy.mjs';
import { createVirtualTools } from './tools.mjs';

const VIRTUAL_GUIDE = `OpenKNX Virtual (tools virtual_*): a simulated KNX plant, not the real installation.
- Changes are saved in the plant at once; there is no undo.
- virtual_line_delete of a line with content, and virtual_device_delete and virtual_device_reset of a device that would lose programmed data or has open tunnels, change nothing at first and answer with the consequences and force: show them to the user, then call again with the same arguments and force.
- virtual_group_write sends on the virtual bus only and is refused while the plant is coupled to the real KNX bus (virtual_plant_get: coupling.coupled).
- Devices are addressed by id or individual address; serial numbers and keys are never given or needed.`;

export function createVirtualMcp(control, { createTools = createVirtualTools, access = null } = {}) {
  const policy = createMcpPolicy(control, { access });
  const all = createTools(control);
  policy.access.register('virtual', { tools: () => all.list });

  const dicts = { en: { ...DICTS.en, ...virtualEn } };
  const translate = () => { let lang = ''; try { lang = control.settings().settings?.lang ?? ''; } catch { } return createI18n(mcpTitleLang(lang), { dicts }).t; };

  async function call(name, args = {}, context = {}) {
    assertToken(context);
    const p = policy.current();
    const def = all.list.find((t) => t.name === name);
    if (!p.enabled || !def || !p.allowed.has(name)) throw new McpError(INVALID_PARAMS, `Unknown tool: ${name}`);
    return changeGate.run(() => assertToken(context), () => all.run(name, args, { token: context.token }));
  }

  return {
    enabled: () => policy.current().enabled,
    guide: () => VIRTUAL_GUIDE,
    tools: ({ all: every = false } = {}) => { const { enabled, allowed } = policy.current(); return enabled ? mcpTitledTools(all.list.filter((t) => every || allowed.has(t.name)), translate()) : []; },
    call,
    info: () => { const { allowed } = policy.current(); return { allowedActions: VIRTUAL_ACTIONS.names.filter((n) => allowed.has(n)) }; },
  };
}
