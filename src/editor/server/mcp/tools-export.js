import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { exportGaXml, exportGaCsvDetailed, exportOpenKnxTsv, exportGaEsf, esfAutoCharset, esfLinkedCount, gaExportBytes, gaExportFileName, csvOptionsOf, CSV_NAMES, CSV_ADDRESS, GaExportError } from '../../../shared/core/ga-export.js';
import { gaStyleOf } from '../../../shared/core/group-addresses.js';
import { NAME_MAX } from '../../../shared/server/mcp/tempfiles.js';
import { ToolError, gaEntries } from './ids.js';
import { PROJECT_PROP, enT, tempfilesOf } from './common.js';
import { tokenOf } from './lease.js';

const FORMATS = ['xml', 'csv', 'tsv', 'esf'];
const SEPARATORS = { tab: '\t', comma: ',', semicolon: ';' };

function fileName(projectName, format) {
  const full = gaExportFileName(projectName, format).replace(/[\p{Cc}\p{Cf}]/gu, '');
  const ext = full.slice(full.lastIndexOf('.'));
  return full.length > NAME_MAX ? `${full.slice(0, NAME_MAX - ext.length)}${ext}` : full;
}

export const EXPORT_DEFS = [
  {
    name: 'editor_ga_export',
    label: N_('Exportiert die Gruppenadressen eines Projekts als Datei in die Ablage.'),
    title: 'Export group addresses',
    description: 'Exports the group addresses of a project like the editor does: xml (ETS group address XML), csv (simple or detailed), tsv (OpenKNX tool) or esf (OPC export, linked addresses only). The file is always put into the temporary storage; the answer holds tempfile_id, file_name, size and the number of addresses, never the content. Fetch it with tempfile_download. Nothing in the project is changed.',
    inputSchema: schema({
      project: PROJECT_PROP,
      format: { type: 'string', pattern: `^(${FORMATS.join('|')})$`, description: `One of ${FORMATS.join(', ')}.` },
      names: { type: 'string', pattern: `^(${CSV_NAMES.join('|')})$`, description: 'csv only: levels (name columns per level), leaf (own name) or path. Default depends on the project.' },
      address: { type: 'string', pattern: `^(${CSV_ADDRESS.join('|')})$`, description: 'csv only: text ("1/2/3"), parts (one column per level) or number. Default depends on the project.' },
      header: { type: 'boolean', description: 'csv only: write the header line (default true).' },
      separator: { type: 'string', pattern: `^(${Object.keys(SEPARATORS).join('|')})$`, description: 'csv only: tab (default), comma or semicolon.' },
    }, ['project', 'format']),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
];

export function exportTools(ctx, { tempfiles = null, mayExport = null } = {}) {
  const { projects, projectOf, projectRef, readProject } = ctx;

  function build(row, p, args) {
    const tree = p.groupAddresses ?? { mains: [] };
    if (args.format === 'xml') return { text: exportGaXml(tree) };
    if (args.format === 'tsv') return { text: exportOpenKnxTsv(tree) };
    if (args.format === 'esf') {
      const { text, unlinked } = exportGaEsf(tree, { info: projects.groupAddressOpcInfo(row.id), projectName: p.name ?? row.name });
      return { text: text.normalize('NFC'), unlinked };
    }
    const style = gaStyleOf(tree);
    const allowed = csvOptionsOf(style);
    for (const [key, list] of [['names', allowed.names], ['address', allowed.address]]) {
      if (args[key] !== undefined && !list.includes(args[key])) throw new ToolError(`Invalid arguments: ${key} "${args[key]}" is not possible in this group address style; use ${list.join(' or ')}.`);
    }
    return exportGaCsvDetailed(tree, { names: args.names, address: args.address, header: args.header, separator: SEPARATORS[args.separator ?? 'tab'] });
  }

  const handlers = {
    editor_ga_export(args) {
      const store = tempfilesOf(tempfiles);
      const row = projectOf(args.project);
      const p = readProject(row);
      if (args.format !== 'csv') {
        const extra = ['names', 'address', 'header', 'separator'].find((k) => args[k] !== undefined);
        if (extra) throw new ToolError(`Invalid arguments: "${extra}" is only used with format csv.`);
      }
      let out;
      try { out = build(row, p, args); } catch (e) {
        if (e instanceof GaExportError) throw new ToolError(enT(e.message));
        throw e;
      }
      const esf = args.format === 'esf';
      const linked = esf ? esfLinkedCount(out.text) : null;
      if (esf && !linked) throw new ToolError('No group address is linked; there is nothing to export.');
      const { bytes, unmappable } = gaExportBytes(out.text, args.format, esf ? esfAutoCharset(out.text) : undefined);
      const epoch = projects.lockEpoch?.(row.id) ?? 0;
      const keep = () => !projects.lockState(row.id).locked && projects.isOpen(row.id) && (projects.lockEpoch?.(row.id) ?? 0) === epoch && (mayExport ? mayExport() : true);
      const slot = store.reserve(tokenOf()?.id ?? null, { name: fileName(p.name ?? row.name, args.format), origin: { kind: 'export' }, keep });
      const entry = slot.fill(Buffer.from(bytes));
      return {
        project: projectRef(row), format: args.format, tempfile_id: entry.tempfile_id, file_name: entry.file_name, size: entry.size, sha256: entry.sha256, expires_at: entry.expires_at,
        addresses: linked ?? gaEntries(p.groupAddresses ?? { mains: [] }).length,
        ...(out.ambiguous?.length && { ambiguous_names: out.ambiguous.slice(0, 20) }),
        ...(out.unlinked !== undefined && { unlinked: Array.isArray(out.unlinked) ? out.unlinked.length : out.unlinked }),
        ...(unmappable?.length && { unmappable: unmappable.slice(0, 20) }),
      };
    },
  };
  return { handlers, sources: {} };
}
