import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { PAGING_PROPS, fitPage } from '../../../shared/server/mcp/paging.js';
import { FORCE_NOTE } from '../../../shared/server/mcp/confirm.js';
import { NAME_MAX } from '../../../shared/server/mcp/tempfiles.js';
import { ATTACHMENT_COMMENT_MAX, ATTACHMENT_NAME_MAX, isEtsAppAttachment } from '../../../shared/core/project-attachments.js';
import { ToolError } from './ids.js';
import { PROJECT_PROP, NOTE, cut, tempfilesOf } from './common.js';
import { writeTool, FORCE_PROP } from './tools-aufbau-kit.js';
import { createForce } from './confirm.js';
import { tokenOf } from './lease.js';

const NAME_PROP = { type: 'string', minLength: 1, maxLength: ATTACHMENT_NAME_MAX, description: 'Exact file name as listed by editor_attachment_list.' };
const NOT_FOUND = 'There is no project file with this name (see editor_attachment_list).';
const UNDO_NOTE = 'Project files are not part of the undo history: editor_history_undo does not bring the file back. Download it first with editor_attachment_download.';

export const ATTACHMENT_READ_DEFS = [
  {
    name: 'editor_attachment_list',
    label: N_('Listet die Dateien auf, die am Projekt hängen.'),
    title: 'List project files',
    description: `The files attached to a project (ETS "project files"): name, kind (file or etsApp), comment and size in bytes. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, ...PAGING_PROPS }, ['project']),
  },
  {
    name: 'editor_attachment_download',
    label: N_('Legt eine Datei des Projekts in die Ablage.'),
    title: 'Download a project file',
    description: 'Puts one project file into the temporary storage; fetch it with tempfile_download. The answer holds tempfile_id, size and sha256, never the content.',
    inputSchema: schema({ project: PROJECT_PROP, name: NAME_PROP }, ['project', 'name']),
  },
];

export const ATTACHMENT_DEFS = [
  writeTool({
    name: 'editor_attachment_create',
    label: N_('Hängt eine Datei aus der Ablage an das Projekt.'),
    title: 'Attach a file to the project',
    description: 'Attaches a file from the temporary storage (tempfile_upload first) to the project of the lease. A name that is already attached is refused, nothing is overwritten. Not part of the undo history.',
    properties: {
      tempfile_id: { type: 'string', minLength: 1, maxLength: 40, description: 'tempfile_id of the file.' },
      name: { ...NAME_PROP, description: 'File name in the project (default: the name of the temporary file).' },
      comment: { type: 'string', maxLength: ATTACHMENT_COMMENT_MAX, description: 'Comment of the file (not possible for ETS Apps, .etsapp).' },
    },
    required: ['tempfile_id'],
  }),
  writeTool({
    name: 'editor_attachment_delete',
    label: N_('Löscht eine Datei aus dem Projekt.'),
    title: 'Delete a project file',
    description: 'Deletes one file from the project of the lease. Always needs force: the first call deletes nothing and answers with the file, a warning and force; show it to the user and only after agreement call again with the same arguments and force. Deleted project files cannot be brought back with editor_history_undo.',
    properties: { name: NAME_PROP, force: FORCE_PROP },
    required: ['name'],
  }, { destructive: true }),
];

function storageName(name) {
  if (name.length <= NAME_MAX) return name;
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 && name.length - dot <= 20 ? name.slice(dot) : '';
  return `${name.slice(0, NAME_MAX - ext.length)}${ext}`;
}

export function attachmentTools(ctx, { tempfiles = null, lease = null, mayDownloadAttachment = null } = {}) {
  const { projects, projectOf, projectRef } = ctx;
  const force = createForce();
  const out = (a) => ({ name: a.name, kind: a.kind, comment: cut(a.comment), size: a.size });
  const fileOf = (prj, name) => {
    const a = projects.listAttachments(prj).find((x) => x.name === name);
    if (!a) throw new ToolError(NOT_FOUND);
    return a;
  };
  function underLease(args, fn) {
    if (!lease) throw new ToolError('Changing projects is not available.');
    const row = projectOf(lease.projectOf(args.lease_id));
    return lease.underLease(args.lease_id, (prj) => fn(prj, row));
  }

  const handlers = {
    editor_attachment_list(args) {
      const row = projectOf(args.project);
      return fitPage(projects.listAttachments(row.id), args, (pg) => ({ project: projectRef(row), files: pg.items.map(out), total: pg.total, next_cursor: pg.next_cursor }), { source: 'knx-project' });
    },

    editor_attachment_download(args) {
      const store = tempfilesOf(tempfiles);
      const row = projectOf(args.project);
      const a = fileOf(row.id, args.name);
      const f = projects.attachmentFile(row.id, a.name);
      if (!f) throw new ToolError('This project file is missing in the project and cannot be read.');
      const epoch = projects.lockEpoch?.(row.id) ?? 0;
      const keep = () => !projects.lockState(row.id).locked && projects.isOpen(row.id) && (projects.lockEpoch?.(row.id) ?? 0) === epoch && (mayDownloadAttachment ? mayDownloadAttachment() : true);
      const slot = store.reserve(tokenOf()?.id ?? null, { name: storageName(a.name), origin: { kind: 'export' }, keep });
      const entry = slot.fill(Buffer.from(f.data));
      return { project: projectRef(row), name: a.name, kind: a.kind, tempfile_id: entry.tempfile_id, file_name: entry.file_name, size: entry.size, sha256: entry.sha256, expires_at: entry.expires_at };
    },

    editor_attachment_create(args) {
      const file = tempfilesOf(tempfiles).get(tokenOf()?.id ?? null, args.tempfile_id);
      if (file.redacted) throw new ToolError('This temporary file is a redacted copy and cannot be attached.');
      const name = args.name ?? file.name;
      if (args.comment && isEtsAppAttachment(name)) throw new ToolError('The comment of an ETS App (.etsapp) cannot be set.');
      return underLease(args, (prj, row) => {
        const same = projects.listAttachments(prj).find((x) => x.name.toLowerCase() === name.toLowerCase());
        if (same) throw new ToolError(`A project file ${JSON.stringify(same.name)} already exists; nothing is overwritten. Use another name.`, { untrusted: true });
        let { attachment } = projects.addAttachment(prj, { name, data: file.data });
        if (args.comment) attachment = projects.setAttachmentComment(prj, attachment.name, args.comment);
        return { project: projectRef(row), added: out(attachment), sha256: file.sha256 };
      });
    },

    editor_attachment_delete(args) {
      return underLease(args, (prj, row) => {
        const a = fileOf(prj, args.name);
        const r = force({ tool: 'editor_attachment_delete', given: args.force, key: JSON.stringify([prj, projects.stateId(prj), a.name]), preview: { project: projectRef(row), file: out(a), warning: UNDO_NOTE }, note: FORCE_NOTE });
        if (r.answer) return r.answer;
        try { projects.removeAttachment(prj, a.name); } catch (e) { r.back(); throw e; }
        return { project: projectRef(row), removed: out(a) };
      });
    },
  };
  return { handlers, sources: {} };
}
