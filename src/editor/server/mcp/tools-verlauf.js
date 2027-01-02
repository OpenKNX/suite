import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { PAGING_PROPS, fitPage } from '../../../shared/server/mcp/paging.js';
import { ASSISTANT_OWNER } from '../store/projects/history.js';
import { ToolError, gaEntries } from './ids.js';
import { PROJECT_PROP, NOTE, enT, cut } from './common.js';

export const STEPS_AT_ONCE = 50;

export const HISTORY_READ_DEFS = [
  {
    name: 'editor_history_list',
    label: N_('Listet die letzten Änderungen am Projekt auf.'),
    title: 'Change history',
    description: `The undo history of a project, newest first: time, description, object, by_assistant (made over MCP) and undone (taken back, can be redone). can_undo / can_redo say whether editor_history_undo / _redo would work now, undoable_steps / redoable_steps how many steps at once. The history is kept in memory only and is empty after a restart or after closing the project. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, ...PAGING_PROPS }, ['project']),
  },
];

const writeDef = (name, label, title, description) => ({
  name, label, title, description,
  inputSchema: schema({
    lease_id: { type: 'string', minLength: 1, maxLength: 100, description: 'lease_id from editor_edit_begin.' },
    steps: { type: 'integer', minimum: 1, maximum: STEPS_AT_ONCE, description: `Number of steps (default 1, maximum ${STEPS_AT_ONCE}).` },
  }, ['lease_id']),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
});

export const HISTORY_DEFS = [
  writeDef('editor_history_undo', N_('Nimmt eigene Änderungen des Assistenten zurück.'), 'Undo own changes',
    'Takes back the latest changes of the project of the lease, only changes made over MCP (by_assistant in editor_history_list). If a change of the user is among the requested steps, nothing is undone. editor_history_redo restores them.'),
  writeDef('editor_history_redo', N_('Stellt zurückgenommene Änderungen des Assistenten wieder her.'), 'Redo own changes',
    'Restores changes made over MCP that were taken back (undone in editor_history_list). If a change of the user is among the requested steps, nothing is restored.'),
];

const WORDS = {
  undo: { done: 'undone', verb: 'undo' },
  redo: { done: 'redone', verb: 'redo' },
};
const FAILURES = {
  historyMoved: 'The history changed in the meantime. Call editor_history_list and decide again.',
  historyBusy: 'An affected device is being programmed right now. Try again when programming has finished.',
  historyStale: 'The project no longer matches this step (it was changed by something that is not in the history), so it cannot be taken back or restored.',
};

const describe = (step) => (step.label?.key ? enT(step.label.key, step.label.params ?? {}) : '');

function objectOf(step, project) {
  const o = step.object;
  if (!o?.kind) return null;
  if (o.kind === 'device') {
    const d = project.devices?.find((x) => x.id === o.id);
    if (d) return { kind: o.kind, address: d.address ?? '', name: d.name ?? '' };
  }
  if (o.kind === 'groupAddress') {
    const g = gaEntries(project.groupAddresses).find((x) => x.id === o.id);
    if (g) return { kind: o.kind, address: g.text, name: g.name ?? '' };
  }
  return { kind: o.kind, ...(o.text && { name: cut(o.text) }) };
}

const stepOut = (step, project, more = {}) => {
  const object = objectOf(step, project);
  return { time: step.at, description: cut(describe(step)), ...(object && { object }), by_assistant: step.assistant === true, ...more };
};

const ahead = (H, dir) => (!H ? [] : dir === 'undo' ? H.steps.slice(0, H.cursor + 1).reverse() : H.steps.slice(H.cursor + 1));
const ownCount = (steps) => { const i = steps.findIndex((s) => !s.assistant); return i < 0 ? steps.length : i; };

export function historyTools(ctx, { lease = null, historyBusy = null } = {}) {
  const { projects, projectOf, projectRef } = ctx;

  function move(args, dir) {
    if (!lease) throw new ToolError('Changing projects is not available.');
    const row = projectOf(lease.projectOf(args.lease_id));
    const n = args.steps ?? 1;
    const { done, verb } = WORDS[dir];
    return lease.underLease(args.lease_id, (prj, { lender }) => {
      const owner = lender ?? ASSISTANT_OWNER;
      const H = projects.historyState(prj);
      const list = H?.win === owner ? ahead(H, dir) : [];
      const own = ownCount(list);
      if (own < n) {
        const other = list[own];
        const why = other
          ? `${own ? `only ${own} of your steps come before` : 'the next step is'} a change of the user (${JSON.stringify(cut(describe(other)))})`
          : list.length ? `there are only ${own} step(s) to ${verb}` : `there is no step to ${verb}`;
        throw new ToolError(`Nothing was ${done}: ${why}. Only your own changes can be ${done}; see editor_history_list.`, { untrusted: true });
      }
      const before = projects.readProjectShared(prj);
      const moved = list.slice(0, n);
      const target = dir === 'undo' ? H.cursor - n : H.cursor + n;
      let out;
      try { out = projects.historyGoto(prj, owner, target < 0 ? null : H.steps[target].id, historyBusy ? { busy: historyBusy } : {}); } catch (e) {
        const code = e?.extra?.code;
        if (e?.extra?.cursor !== undefined) throw new ToolError(`Only a part of the steps was ${done}, or the project cannot be read at the moment. Call editor_history_list before doing anything else.`, { failed: true });
        if (Object.hasOwn(FAILURES, code ?? '')) throw new ToolError(`Nothing was ${done}. ${FAILURES[code]}`);
        return ctx.guarded(() => { throw e; });
      }
      const after = projects.readProjectShared(prj);
      const devices = (out.changed.devices ?? []).map((x) => {
        const d = after.devices?.find((y) => y.id === x.id);
        const was = d ?? before.devices?.find((y) => y.id === x.id);
        return { address: was?.address ?? '', name: was?.name ?? '', ...(!d && { removed: true }) };
      });
      return { project: projectRef(row), [done]: moved.map((s) => stepOut(s, known(s, before, after))), devices };
    });
  }
  const known = (step, before, after) => (objectOf(step, after)?.address === undefined ? before : after);

  const handlers = {
    editor_history_list(args) {
      const row = projectOf(args.project);
      const H = projects.historyState(row.id);
      const owner = projects.leaseOf(row.id)?.lender ?? projects.editHolder(row.id)?.win ?? ASSISTANT_OWNER;
      const project = projects.readProjectShared(row.id);
      const steps = (H?.steps ?? []).map((s, i) => [s, i]).reverse();
      const count = (dir) => (H?.win === owner ? ownCount(ahead(H, dir)) : 0);
      const [undo, redo] = [count('undo'), count('redo')];
      return fitPage(steps, args, (pg) => ({
        project: projectRef(row), can_undo: undo > 0, can_redo: redo > 0, undoable_steps: undo, redoable_steps: redo,
        steps: pg.items.map(([s, i]) => stepOut(s, project, { undone: i > H.cursor })),
        ...(H?.dropped && { older_steps_dropped: H.dropped }), total: pg.total, next_cursor: pg.next_cursor,
      }));
    },
    editor_history_undo: (args) => move(args, 'undo'),
    editor_history_redo: (args) => move(args, 'redo'),
  };
  return { handlers, sources: {} };
}
