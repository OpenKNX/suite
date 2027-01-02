import { sectionHead } from '../../shared/ui/settings-card.js';
import { createMcpFunctions } from '../../shared/ui/mcp-functions.js';
import { renderMcpTokenSection } from '../../shared/ui/mcp-token-section.js';
import { copyButton } from '../../shared/ui/mcp-copy.js';
import { createCallPage } from '../../shared/ui/mcp-call-page.js';
import { createToolNames } from '../../shared/ui/mcp-call-text.js';
import { createPropsShell } from '../../shared/ui/props-shell.js';
import { el } from '../../shared/ui/dom.js';
import { uiSelect } from '../../shared/ui/ui-select.js';
import { sample, frame, row } from './helfer.js';

export const SECTIONS_ANSICHTEN_MCP = [
  { name: 'settings-mcp', bereich: 'ansichten', doku: 'ansichten/mcp-funktionen.md', title: 'OpenKNX MCP: „Funktionen“, Vorlagen und Karten', css: 'src/shared/design/components/settings-view.css', api: 'mcp-functions.js: createMcpFunctions({ onChange }) → { element, update(view, { error }) } · mcp-token-section.js: renderMcpTokenSection(ctx, { sectionHead }) · ctx.config.api.mcpToken (list, create, rename, revoke)',
    intro: 'Ansicht „Funktionen“ von OpenKNX MCP (Menü der Bereiche links, Werkzeugleiste mit Alle auf-/zuklappen, Standardwert und Suche, rechts die Liste mit Spaltenkopf). Zustände: aktiv · nicht aktiv (Liste blass, Hinweis) · Freigaben nicht lesbar. Dazu die Karten „Sicherheitshinweis“, „Adresse“ und je Programm (Vorlagen), „Protokoll“ (Einstellungen → Allgemein) und „Token“ (Einstellungen → Zugriff). Zustände der Tokens: keines · zwei Tokens mit Namen · Datei beschädigt · Lesefehler (api als Attrappe, feste Beispielwerte).',
    build(body) {
      const bare = (sec) => {
        sec.removeAttribute('data-section');
        sec.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
        sec.querySelectorAll('label[for]').forEach((l) => l.removeAttribute('for'));
        return sec;
      };
      const L = (de, en = de) => ({ de, en });
      const action = (name, short, kind, allowed, extra = {}) => ({ name, short: L(short), label: L(`${short} (Beispiel)`), kind, allowed, default: kind === 'read', ...extra });
      const areas = () => [
        { id: 'basics', label: L('Allgemein'), topics: [{ id: 'general', label: L('Grundfunktionen'), actions: [action('about', 'Übersicht', 'read', true, { fixed: true })],
            topics: [{ id: 'tempfile', label: L('Dateiablage'), actions: [action('tempfile_list', 'Auflisten', 'read', true, { fixed: true })] }] },
          { id: 'diagnose', label: L('Diagnose'), topics: [{ id: 'groupmonitor', label: L('Gruppenmonitor'), actions: [action('diagnose_groupmonitor_read', 'Wert abfragen', 'read', true, { hint: L('Fragt den Wert einer Gruppenadresse auf dem Bus ab') })] }] }] },
        { id: 'editor', label: L('Editor'), topics: [
          { id: 'projects', label: L('Projekte'), actions: [action('editor_project_list', 'Auflisten', 'read', true), action('editor_project_open', 'Öffnen', 'write', false, { hint: L('Öffnet ein Projekt, ein Passwort steht dann im Chat') }), action('editor_device_delete', 'Gerät löschen', 'destructive', false)] },
        ] },
      ];
      const area = ({ active = true, damaged = false, open = false, nav = '' } = {}) => {
        const view = { active, ...(damaged && { damaged: true }), areas: areas() };
        const functions = createMcpFunctions({ onChange: (actions) => {
          const walk = (list = []) => list.forEach((x) => { x.actions?.forEach((a) => { if (Object.hasOwn(actions, a.name)) a.allowed = actions[a.name] ?? a.default; }); walk(x.topics); });
          view.areas.forEach((a) => walk(a.topics));
          functions.update(view);
        } });
        functions.update(view);
        if (open) functions.element.querySelector('[data-action="mcp-expand"]').click();
        if (nav) functions.element.querySelectorAll('.view-nav, .view-head').forEach((n) => { n.style.width = nav; });
        return functions.element;
      };
      const note = (text) => el('p', 'settings-hint', { text });
      const card = (icon, title, ...kids) => el('section', 'settings-section settings-mcp-wide', {}, sectionHead(icon, title), ...kids);
      const notice = () => card('shield-alert-outline', 'Sicherheitshinweis',
        note('Über MCP liest und ändert ein Agent Projekte und Geräte. Die Daten werden dabei unverschlüsselt verarbeitet, auch die aus verschlüsselten Projekten. Je nach Agent gehen sie an dessen Anbieter.'),
        note('MCP nur in gesicherten und vertrauenswürdigen Umgebungen verwenden.'));
      const address = () => {
        const url = 'http://localhost:6569/api/mcp';
        const input = el('input', 'project-input settings-mcp-value', { type: 'text', readonly: '', spellcheck: 'false', 'aria-label': 'Adresse' });
        input.value = url;
        input.setAttribute('value', url);
        return card('link-variant', 'Adresse', note('Erlaubt einem Agenten, über das Model Context Protocol (MCP) mit der OpenKNX Suite zu arbeiten. Gilt für Editor, Gerätemanager und Virtual gemeinsam. Was er darf, steht im Reiter „Funktionen“.'),
          el('div', 'settings-mcp-row', {}, input, copyButton({}, 'mcp-copy-address', 'Adresse kopieren', () => url)));
      };
      const program = () => {
        const code = 'claude mcp add --transport http openknx http://localhost:6569/api/mcp --header "Authorization: Bearer <token>"';
        const tokens = el('button', 'about-link', { type: 'button', text: 'Zu den Tokens' });
        return card('console-line', 'Claude Code', note('Anstelle von <token> das Token eintragen. Tokens werden in den Einstellungen unter „Zugriff“ erstellt.'),
          el('div', 'project-setting', {}, el('div', 'project-setting-label', { text: 'Befehl' }),
            el('div', 'settings-mcp-row is-top', {}, el('pre', 'settings-mcp-code', { text: code, tabindex: '0', 'aria-label': 'Befehl' }), copyButton({}, 'mcp-copy-snippet', 'Konfiguration kopieren', () => code))), tokens);
      };
      const keep = () => bare(el('section', 'settings-section', { 'data-section': 'log' }, sectionHead('format-list-bulleted-square', 'Protokoll'),
        el('div', 'project-setting', {}, note('Die Aufrufe des Agenten werden unverschlüsselt gespeichert. Passwörter und Schlüssel sind nicht enthalten.'),
          el('div', 'project-select-box settings-field', {}, uiSelect('project-input project-select', { 'aria-label': 'Aufbewahren' }, [{ value: '7', label: '7 Tage Aufbewahrung', selected: true }], { search: false }), el('span', 'project-select-chevron mdi mdi-chevron-down')))));
      const two = [
        { id: 'a', name: 'Claude Desktop', hint: 'okx_mcp_…Ab3d', createdAt: '2026-12-20T09:15:00', lastUsedAt: '2026-12-21T17:40:00' },
        { id: 'b', name: 'Laptop', hint: 'okx_mcp_…x9Qe', createdAt: '2026-12-22T11:05:00', lastUsedAt: null },
      ];
      const token = (first, { failure = null, damaged = false } = {}) => {
        let tokens = first;
        const list = () => ({ tokens, ...(damaged && { damaged: true }) });
        const api = {
          list: async () => { if (failure) throw failure; return list(); },
          create: async (name) => {
            const entry = { id: `n${tokens.length}`, name, hint: 'okx_mcp_…uster', createdAt: '2026-12-26T12:00:00', lastUsedAt: null };
            tokens = [...tokens, entry];
            return { ...entry, ...list(), token: 'okx_mcp_Beispiel-Token-nur-fuer-die-Musterseite' };
          },
          rename: async (id, name) => { tokens = tokens.map((x) => (x.id === id ? { ...x, name } : x)); return list(); },
          revoke: async (id) => { tokens = tokens.filter((x) => x.id !== id); return list(); },
        };
        return bare(renderMcpTokenSection({ config: { api: { mcpToken: api } }, setStatus() {} }, { sectionHead }));
      };
      const shot = (caption, card, width = 470) => sample(caption, frame('sg-fixed', `width:${width}px`, card));
      body.append(
        row(shot('Sicherheitshinweis (Agents → Allgemein)', notice(), 640), shot('Adresse mit Kopierknopf', address(), 640), shot('Protokoll: Aufbewahrung (Einstellungen → Allgemein)', keep())),
        row(shot('Karte eines Programms (Vorlagen): Schnipsel mit Kopierknopf und Verweis zu den Tokens', program(), 640)),
        row(shot('MCP aktiv, aufgeklappt (ab 790 px Inhalt mit Spalte „Tool“)', area({ open: true, nav: '150px' }), 960)),
        row(shot('MCP nicht aktiv (Liste blass, Hinweis)', area({ active: false }), 900), shot('Schmal: ohne Spalte „Tool“', area({ open: true }), 760)),
        row(shot('Freigaben nicht lesbar', area({ active: false, damaged: true }), 900)),
        row(shot('Keine Tokens: Name eingeben, „Token erstellen“ zeigt den Klartext', token([]), 640), shot('Zwei Tokens: je Zeile „Umbenennen“ und „Widerrufen“ (mit Rückfrage)', token(two), 640)),
        row(shot('Datei beschädigt', token([], { damaged: true })), shot('Lesefehler', token([], { failure: new Error('Server-Antwort 500') }))));
    } },
  { name: 'mcp-protokoll', bereich: 'ansichten', doku: 'ansichten/mcp-protokoll.md', title: 'MCP-Protokoll: Leiste, Tabelle, Eigenschaften', css: 'src/shared/design/components/column-table.css', api: 'mcp-call-page.js: createCallPage({ entries, names, storeKey, scope, rangeKey, range, auto, filterKey, onSelected }) → { tools, host, fitToolbar, draw, mounted, details, stats, destroy } · mcp-call-list.js: createCallList, createCallControls · mcp-call-text.js: createToolNames, callDetails',
    intro: 'Eine Ansicht für OpenKNX MCP (Reiter „Protokoll“) und den Editor (Diagnose → MCP-Protokoll). Zustände je Aufruf: läuft, fertig, Rückfrage, Warnung (abgelehnt, nichts ausgeführt), Fehler, abgebrochen. Ein Klick auf eine Zeile zeigt rechts die Einzelheiten. Auto-Scroll wirkt nur bei Sortierung nach Zeit, sonst ist der Knopf gesperrt.',
    build(body) {
      const view = { areas: [{ topics: [{ id: 'projects', label: { de: 'Projekte' }, actions: [{ name: 'editor_project_list', short: { de: 'Auflisten' }, kind: 'read' }, { name: 'editor_project_open', short: { de: 'Öffnen' }, kind: 'write' }] },
        { id: 'groupmonitor', label: { de: 'Gruppenmonitor' }, actions: [{ name: 'diagnose_groupmonitor_read', short: { de: 'Wert abfragen' }, kind: 'read' }] }] }] };
      const at = new Date(2026, 11, 30, 10, 15, 0).getTime();
      const call = (id, state, app, tool, what, ms, extra = {}) => ({ id, at: at + id * 7000, app, tool, what, ms, state, token: 'Claude Code', ...extra });
      const entries = [
        call(1, 'ok', 'editor', 'editor_project_list', 'Projekte auflisten', 42),
        call(2, 'ask', 'editor', 'editor_project_open', 'Haus Muster öffnen', 8, { result: 'Rückfrage zum Passwort' }),
        call(3, 'error', 'basics', 'diagnose_groupmonitor_read', '1/2/3 abfragen', 3100, { result: 'Keine Verbindung' }),
        call(4, 'aborted', 'editor', 'editor_project_open', 'Büro öffnen', 1200),
        call(5, 'ok', 'devices', 'editor_project_list', 'Geräte auflisten', 210, { args: [['Filter', '5 Einträge']], result: '5 Einträge' }),
        call(6, 'warn', 'editor', 'editor_project_open', 'Lager öffnen', 5, { result: 'Projekt nicht gefunden' }),
      ];
      const page = (scope, { select = false, sortByWhat = false } = {}) => {
        const names = createToolNames(() => view);
        const shell = createPropsShell({ openKey: `sg.${scope}.props`, tabs: [['general', 'information-outline', 'Allgemein']], cls: 'mcp-props' });
        const draw = () => shell.body.replaceChildren(...(callPage.details() ?? [el('p', 'props-empty', { text: 'Wähle links einen Eintrag, um seine Einzelheiten zu sehen.' })]));
        const callPage = createCallPage({ entries: () => entries, names, storeKey: `sg.cols.${scope}`, scope, rangeKey: `sg.${scope}.range`, range: 'all', auto: { on: true }, onSelected: draw });
        const toolbar = el('div', 'cat-toolbar home-toolbar', {}, ...callPage.tools);
        callPage.fitToolbar(toolbar);
        const main = el('div', '', { style: 'display:flex;flex:1;min-height:0' }, callPage.host, ...(select ? [shell.element, shell.rail] : []));
        const node = el('div', '', { style: 'display:flex;flex-direction:column;height:260px;background:var(--color-surface)' }, el('div', 'cat-top home-top', {}, toolbar), main);
        draw();
        requestAnimationFrame(() => {
          callPage.draw();
          if (sortByWhat) callPage.host.querySelector('th[data-key="what"]')?.click();
          if (select) callPage.host.querySelector('tbody tr[data-id="5"]')?.click();
        });
        return node;
      };
      const shot = (caption, node, width) => sample(caption, frame('sg-fixed', `width:${width}px`, node));
      body.append(
        row(shot('Sortiert nach Zeit: Auto-Scroll an; rechts die Eigenschaften des gewählten Aufrufs', page('mcp-log-sg', { select: true }), 940)),
        row(shot('Sortiert nach „Was“: Auto-Scroll gesperrt; schmal fallen Spalten weg', page('mcp-log-sg-narrow', { sortByWhat: true }), 620)));
    } },
];
