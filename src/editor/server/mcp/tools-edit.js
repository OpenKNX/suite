import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { ToolError } from './ids.js';
import { PROJECT_PROP } from './common.js';

const ANNOTATIONS = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const edit = (def) => ({ ...def, annotations: ANNOTATIONS, queue: 'none' });

export const EDIT_DEFS = [
  edit({
    name: 'editor_edit_begin',
    label: N_('Übernimmt die Bearbeitung eines Projekts; die Fenster sind so lange nur lesbar.'),
    title: 'Borrow the editing lock',
    description: 'Borrows the editing lock of a project before changing it: a checkpoint is created, the window of the user saves pending input and all windows become read-only. Returns lease_id and state. based_on is the state from a reading tool; if the project changed since then, the call fails and you have to read again. The lease has no time limit and lasts until you return it or the user takes the editing over. If you lost the lease_id, call this again: you get your running lease back. An archived project is read-only: unarchive true borrows it only to bring it back. Call editor_edit_end as soon as you are done.',
    inputSchema: schema({ project: PROJECT_PROP, reason: { type: 'string', minLength: 1, maxLength: 200, description: 'What you are going to do (language of the user).' }, based_on: { type: 'string', minLength: 1, maxLength: 64, description: 'state from editor_project_get, editor_device_get or editor_ga_get.' }, unarchive: { type: 'boolean', description: 'Only for an archived project that you bring back with editor_project_update (only archived false).' } }, ['project', 'reason']),
  }),
  edit({
    name: 'editor_edit_end',
    label: N_('Gibt die Bearbeitung eines Projekts wieder zurück.'),
    title: 'Return the editing lock',
    description: 'Returns the editing lock borrowed with editor_edit_begin; the window of the user gets it back and reloads.',
    inputSchema: schema({ lease_id: { type: 'string', minLength: 1, maxLength: 64, description: 'lease_id from editor_edit_begin.' } }, ['lease_id']),
  }),
];

export function editTools({ projectOf }, { lease }) {
  const service = () => { if (!lease) throw new ToolError('Changing projects is not available.'); return lease; };
  return {
    sources: {},
    handlers: {
      async editor_edit_begin(args) {
        const row = projectOf(args.project);
        const r = await service().begin({ prj: row.id, reason: args.reason, basedOn: args.based_on, unarchive: args.unarchive === true });
        return { project: { name: row.name, id: row.id }, lease_id: r.leaseId, state: r.state };
      },
      editor_edit_end(args) {
        const r = service().end(args.lease_id);
        return { returned: true, state: r.state };
      },
    },
  };
}
