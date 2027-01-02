import { el } from '../../shared/ui/dom.js';
import { t } from '../../shared/ui/i18n.js';
import { N_ } from '../../shared/core/i18n.js';
import { createSplitter } from '../../shared/ui/splitter.js';
import { createPropsShell } from '../../shared/ui/props-shell.js';
import { createToolNames } from '../../shared/ui/mcp-call-text.js';
import { createCallPage } from '../../shared/ui/mcp-call-page.js';

export function createLogView({ model, access }) {
  let visible = false;
  let namesOf = null;

  const shell = createPropsShell({ openKey: 'openknx.mcp.props', tabs: [['general', 'information-outline', N_('Allgemein')]], cls: 'mcp-props' });
  const page = createCallPage({ entries: () => model.entries(), names: createToolNames(() => access.view()), storeKey: 'openknx.cols.mcp-log', scope: 'mcp-log-app',
    rangeKey: 'openknx.mcp.log.range', range: 'hour', auto: { on: true }, onSelected: () => drawProps() });
  const toolbar = el('div', 'cat-toolbar home-toolbar', {}, ...page.tools);
  page.fitToolbar(toolbar);

  const body = el('div', 'mcp-log-body', {}, page.host, shell.element, shell.rail);
  const element = el('div', 'mcp-log', {}, el('div', 'cat-top home-top', {}, toolbar), body);
  const splitter = createSplitter(shell.element, { key: 'mcp-props', edge: 'left', min: 220, max: () => Math.max(220, element.clientWidth - 300), standard: () => 320 });

  function drawProps() {
    shell.body.replaceChildren(...(page.details() ?? [el('p', 'props-empty', { text: t('Wähle links einen Eintrag, um seine Einzelheiten zu sehen.') })]));
  }
  function draw() {
    namesOf = access.view();
    page.draw();
    drawProps();
  }

  const offModel = model.subscribe(() => { if (visible) draw(); });
  const offAccess = access.subscribe(() => { if (visible && access.view() !== namesOf) draw(); });

  return {
    element,
    setVisible(on) {
      element.hidden = !on;
      const was = visible;
      visible = on;
      if (on && !was) draw();
    },
    destroy() {
      offModel();
      offAccess();
      page.destroy();
      splitter.destroy();
      shell.destroy();
      element.remove();
    },
  };
}
