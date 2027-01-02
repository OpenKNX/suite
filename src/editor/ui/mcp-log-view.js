import { el } from '../../shared/ui/dom.js';
import { t } from '../../shared/ui/i18n.js';
import { propsList } from '../../shared/ui/props-shell.js';
import { createToolNames } from '../../shared/ui/mcp-call-text.js';
import { createCallPage } from '../../shared/ui/mcp-call-page.js';
import { mcpLogStoreOf } from './mcp-log-store.js';

const autos = new Map();

export function createMcpLogArea(ctx, { key }) {
  const store = mcpLogStoreOf(ctx);
  const names = createToolNames(() => store.accessView());
  if (!autos.has(key)) autos.set(key, { on: true });
  const asked = new Set();
  const page = createCallPage({ entries: () => store.entries(), names, storeKey: 'openknx.cols.mcp-log-editor', scope: `mcp-log-${key}`,
    rangeKey: 'openknx.mcp-log.range', range: 'day', auto: autos.get(key), filterKey: `openknx.mcp-log.filter.${key}`, onSelected: () => ctx.renderProps?.() });
  const off = store.subscribe(() => {
    const unknown = store.entries().map((e) => e.tool).filter((tool) => names.nameOf(tool) === tool && !asked.has(tool));
    if (store.accessView() && unknown.length) { for (const tool of unknown) asked.add(tool); store.readAccess(); }
    if (page.host.isConnected) page.draw();
  });

  return {
    tools: () => page.tools,
    main: () => [page.host],
    mount(frame) {
      frame.querySelector('.view-toolbar')?.classList.add('home-toolbar');
      page.mounted();
    },
    props(tab) {
      if (tab === 'stats') {
        return el('div', 'details', {},
          el('header', 'details-head', {}, el('h2', '', { text: t('MCP-Protokoll') }), el('div', 'muted', { text: t('Statistik') })),
          el('section', 'details-section', {}, el('h3', '', { text: t('Aufrufe') }), propsList(page.stats())));
      }
      const nodes = page.details();
      return nodes ? el('div', 'mcp-details', {}, ...nodes) : el('div', 'props-empty', { text: t('Wähle links einen Eintrag, um seine Einzelheiten zu sehen.') });
    },
    destroy() {
      off();
      page.destroy();
    },
  };
}
