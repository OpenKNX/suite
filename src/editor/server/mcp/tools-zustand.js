import { N_ } from '../../../shared/core/i18n.js';
import { Writable } from 'node:stream';
import { schema } from '../../../shared/server/mcp/args.js';
import { PAGING_PROPS, fitPage } from '../../../shared/server/mcp/paging.js';
import { keyValues } from '../../../shared/server/action-log.js';
import { ToolError } from './ids.js';
import { PROJECT_PROP, NOTE, cut } from './common.js';

export const BUS_SOURCE = 'knx-bus';

export const STATE_DEFS = [
  {
    name: 'editor_backup_list',
    label: N_('Listet die Sicherungspunkte und Sicherungen eines Projekts auf.'),
    title: 'Checkpoints and backups',
    description: `Checkpoints and backups of a project, newest first: time, kind (checkpoint or backup), description (reason of a checkpoint or text of a backup), size. Nothing can be restored or downloaded over MCP. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, ...PAGING_PROPS }, ['project']),
  },
  {
    name: 'editor_telegram_log_get',
    label: N_('Zeigt das Telegrammprotokoll eines Projekts, etwa vom Programmieren.'),
    title: 'Telegram log of operations',
    description: `The telegram log of a project (only written while the setting is on): without action the operations (programming, device info …), newest first, with action (from that list) the lines of one operation: telegrams with direction, source, destination and service, and events. Telegram contents are never included. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, action: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$', description: 'action from the list of operations.' }, ...PAGING_PROPS }, ['project']),
  },
];

const unavailable = (what) => new ToolError(`${what} is not available here.`);

const OP_KEYS = ['kind', 'device', 'devices', 'product', 'app', 'result', 'code', 'error', 'mode'];
const NOTE_KEYS = ['device', 'code', 'phase', 'index', 'op', 'origin', 'object', 'way', 'reason', 'kind', 'style', 'procedure', 'skip', 'ms', 'apdu', 'via', 'lines'];
const pick = (kv, keys) => Object.fromEntries(keys.filter((k) => kv[k] !== undefined).map((k) => [k, cut(kv[k])]));
export function logLine(line) {
  const c = line.split('\t');
  const [time, , type] = c;
  if (type === 'FRAME') return { time, type: 'telegram', direction: c[3] === '→' ? 'sent' : 'received', message: c[4], source: c[7], destination: c[8], service: c[9], transport: c[10] };
  if (type === 'OP') return { time, type: 'operation', event: c[3], ...pick(keyValues(c.slice(4)), OP_KEYS) };
  if (type === 'NOTE') return { time, type: 'note', event: c[3], ...pick(keyValues(c.slice(4)), NOTE_KEYS) };
  if (type === 'CONN') return { time, type: 'connection', event: c[3] };
  return null;
}

export function stateTools(ctx, { telegramLog = null } = {}) {
  const { projectOf, projectRef, projects } = ctx;

  const handlers = {
    editor_backup_list(args) {
      const row = projectOf(args.project);
      const s = projects.listSnapshots(row.id);
      const list = [
        ...(s.checkpoints ?? []).map((c) => ({ time: c.created, kind: 'checkpoint', description: c.reason ?? '', size: c.size })),
        ...(s.backups ?? []).map((b) => ({ time: b.created, kind: 'backup', description: cut(b.text), size: b.size, ...(b.auto && { automatic: true }) })),
      ].sort((a, b) => String(b.time).localeCompare(String(a.time)));
      return fitPage(list, args, (pg) => ({ project: projectRef(row), snapshots: pg.items, total: pg.total, next_cursor: pg.next_cursor }));
    },

    async editor_telegram_log_get(args) {
      const row = projectOf(args.project);
      if (!telegramLog) throw unavailable('The telegram log');
      const actions = (await telegramLog.actions()).filter((a) => a.project === row.id);
      if (args.action === undefined) {
        return fitPage(actions, args, (pg) => ({
          project: projectRef(row), enabled: telegramLog.enabled(),
          operations: pg.items.map((a) => ({ action: a.id, kind: a.kind, device: a.device, product: a.product, application: a.app, started: a.startedAt, finished: a.finishedAt, result: a.result, code: a.code, error: a.error === null ? null : cut(a.error), lines: a.lines, ...(a.open && { running: true }) })),
          total: pg.total, next_cursor: pg.next_cursor,
        }), { source: BUS_SOURCE });
      }
      const entry = actions.find((a) => a.id === args.action);
      if (!entry) throw new ToolError(`Operation ${JSON.stringify(args.action)} not found in the telegram log of this project.`);
      const lines = [];
      let header = true;
      const sink = new Writable({ write(chunk, _enc, done) {
        if (header) header = false;
        else { const l = logLine(String(chunk).replace(/\n$/, '')); if (l) lines.push(l); }
        done();
      } });
      await telegramLog.writeAction(entry, sink);
      return fitPage(lines, args, (pg) => ({ project: projectRef(row), action: entry.id, lines: pg.items, total: pg.total, next_cursor: pg.next_cursor }), { source: BUS_SOURCE });
    },
  };
  return { handlers, sources: { editor_telegram_log_get: BUS_SOURCE } };
}
