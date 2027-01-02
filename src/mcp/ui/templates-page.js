import { el } from '../../shared/ui/dom.js';
import { t } from '../../shared/ui/i18n.js';
import { createViewFrame } from '../../shared/ui/side-nav.js';
import { sectionHead } from '../../shared/ui/settings-card.js';
import { copyButton, mcpAddress } from '../../shared/ui/mcp-copy.js';
import { TEMPLATE_KINDS } from './template-kinds.js';

export const knownKind = (id) => TEMPLATE_KINDS.some((k) => k.id === id);
const kindOf = (id) => TEMPLATE_KINDS.find((k) => k.id === id);
export const promptOf = (id) => kindOf(id)?.prompt ?? null;
const menuId = (k) => k.group?.id ?? k.id;
export const kindName = (id) => t(TEMPLATE_KINDS.find((k) => k.id === id)?.name ?? '');

export function createTemplatesPage({ ctx, kind, instructions, onKind, onTokens }) {
  let current = knownKind(kind) ? kind : TEMPLATE_KINDS[0].id;
  const content = el('div', 'settings-sections');
  const frame = createViewFrame({
    icon: 'text-box-multiple-outline', title: t('Agents'), cls: 'settings-frame', selected: menuId(kindOf(current)), tabbed: true, ownTabs: true,
    items: TEMPLATE_KINDS.filter((k, i) => TEMPLATE_KINDS.findIndex((x) => menuId(x) === menuId(k)) === i).map((k) => ({ id: menuId(k), icon: (k.group ?? k).icon, title: t((k.group ?? k).name), divided: (k.group ?? k).divided })),
    onSelect: (id) => { if (id !== menuId(kindOf(current))) go(TEMPLATE_KINDS.find((k) => menuId(k) === id).id); },
  });
  frame.main.append(el('div', 'settings-page', {}, content), instructions);

  frame.tabs.setAttribute('role', 'tablist');
  function drawTabs() {
    const menu = menuId(kindOf(current));
    frame.tabs.replaceChildren(...TEMPLATE_KINDS.filter((k) => menuId(k) === menu).map((k) => {
      const on = k.id === current;
      const title = t(k.tab ?? k.name);
      const b = el('button', on ? 'active' : '', { type: 'button', role: 'tab', 'aria-selected': String(on), tabindex: on ? '0' : '-1', title: t(k.name), 'data-kind': k.id }, el('span', `mdi mdi-${k.icon}`), el('span', '', { text: title }), el('span', 'tab-badge'));
      b.addEventListener('click', () => { if (k.id !== current) go(k.id); });
      return b;
    }));
  }
  frame.tabs.addEventListener('keydown', (e) => {
    const list = [...frame.tabs.children];
    const i = list.indexOf(document.activeElement);
    const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: list.length - 1 }[e.key];
    if (i < 0 || next === undefined) return;
    e.preventDefault();
    const at = Math.max(0, Math.min(list.length - 1, next));
    list[at].click();
    frame.tabs.children[at].focus();
  });
  const go = (id) => { place(id); onKind(id); };
  function place(id) {
    current = id;
    frame.select(menuId(kindOf(id)));
    draw();
  }

  function drawStart() {
    const address = mcpAddress();
    const addressInput = el('input', 'project-input settings-mcp-value', { type: 'text', id: 'mcp-address', readonly: '', spellcheck: 'false' });
    addressInput.value = address;
    const text = (value) => el('p', 'settings-hint', { text: value });
    const notice = el('section', 'settings-section settings-mcp-wide', { 'data-section': 'mcp-notice' },
      sectionHead('shield-alert-outline', t('Sicherheitshinweis')),
      text(t('Über MCP liest und ändert ein Agent Projekte und Geräte. Die Daten werden dabei unverschlüsselt verarbeitet, auch die aus verschlüsselten Projekten. Je nach Agent gehen sie an dessen Anbieter.')),
      text(t('MCP nur in gesicherten und vertrauenswürdigen Umgebungen verwenden.')));
    const head = el('section', 'settings-section settings-mcp-wide', { 'data-section': 'mcp-address' },
      sectionHead('link-variant', t('Adresse')),
      el('p', 'settings-hint', { text: t('Erlaubt einem Agenten, über das Model Context Protocol (MCP) mit der OpenKNX Suite zu arbeiten. Gilt für Editor, Gerätemanager und Virtual gemeinsam. Was er darf, steht im Reiter „Funktionen“.') }),
      el('div', 'settings-mcp-row', {}, addressInput, copyButton(ctx, 'mcp-copy-address', t('Adresse kopieren'), () => address)));
    content.replaceChildren(notice, head);
  }

  function draw() {
    content.dataset.area = current;
    drawTabs();
    const prompt = !!promptOf(current);
    frame.element.classList.toggle('is-instructions', prompt);
    if (prompt) { content.replaceChildren(); return; }
    if (current === 'start') { drawStart(); return; }
    const address = mcpAddress();
    const k = TEMPLATE_KINDS.find((x) => x.id === current);
    const ways = k.ways.map((way) => {
      const snippet = way.build(address);
      return el('div', 'project-setting', { 'data-way': way.language },
        el('div', 'project-setting-label', { text: t(way.title) }),
        ...(way.hint ? [el('p', 'settings-hint', { text: t(way.hint) })] : []),
        el('div', 'settings-mcp-row is-top', {},
          el('pre', 'settings-mcp-code', { text: snippet, tabindex: '0', 'aria-label': t(way.title) }),
          copyButton(ctx, 'mcp-copy-snippet', t('Konfiguration kopieren'), () => snippet)));
    });
    const tokens = el('button', 'about-link', { type: 'button', 'data-action': 'mcp-open-tokens', text: t('Zu den Tokens') });
    tokens.addEventListener('click', () => onTokens());
    const card = el('section', 'settings-section settings-mcp-wide', { 'data-section': 'mcp-kind' },
      sectionHead(k.icon, t(k.name)),
      el('p', 'settings-hint', { text: t('Anstelle von <token> das Token eintragen. Tokens werden in den Einstellungen unter „Zugriff“ erstellt.') }),
      ...ways, tokens);
    content.replaceChildren(card);
  }
  draw();

  return {
    element: frame.element,
    setVisible(on) { frame.element.hidden = !on; },
    setKind(id) {
      if (knownKind(id) && id !== current) place(id);
    },
    kind: () => current,
    destroy() { frame.destroy(); frame.element.remove(); },
  };
}
