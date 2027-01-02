import { fmtBytes } from '../../core/format.js';
import { schema, checkArgs } from '../mcp/args.js';
import { TEMPFILE_MAX, NAME_MAX } from '../mcp/tempfiles.js';

const TEMPFILE_ID = { type: 'string', minLength: 1, maxLength: 40, description: 'tempfile_id of a temporary file (tempfile_upload, tempfile_list).' };
const tool = (name, title, description, inputSchema, readOnly, extra = {}) => ({
  name, title, description, inputSchema, annotations: { readOnlyHint: readOnly, destructiveHint: false, idempotentHint: readOnly, openWorldHint: false, ...extra },
});

export const TEMPFILE_TOOLS = [
  tool('tempfile_upload', 'Upload a temporary file',
    `Prepares the upload of a file from your computer into the temporary storage of the OpenKNX Suite, so that another tool can use it by its tempfile_id (for example to flash it as firmware or to write it to a device). Give file_name (name only), size and sha256 of exactly that file. The answer holds a one-time address (valid 10 minutes, one successful upload, PUT) and a curl command; run it in your shell. Do not send the content through a tool call. The file is kept for 24 hours, only in memory. At most ${fmtBytes(TEMPFILE_MAX, 'en-US')}.`,
    schema({ file_name: { type: 'string', minLength: 1, maxLength: NAME_MAX, description: 'Name of the file, without path.' }, size: { type: 'integer', minimum: 0, maximum: TEMPFILE_MAX, description: 'Size in bytes.' }, sha256: { type: 'string', pattern: '^[0-9a-fA-F]{64}$', description: 'SHA-256 of the file, hex.' } }, ['file_name', 'size', 'sha256']), false),
  tool('tempfile_download', 'Download a temporary file',
    'Returns a one-time address (valid 10 minutes, GET) and a curl command to fetch a temporary file, for example one a tool has put there.',
    schema({ tempfile_id: TEMPFILE_ID }, ['tempfile_id']), true, { idempotentHint: false }),
  tool('tempfile_list', 'List temporary files',
    'Lists the temporary files of this token: tempfile_id, name, size, sha256, origin (upload, or where a tool got it), state (waiting_for_upload, loading, ready, in_use) and expiry.',
    schema({}), true),
  tool('tempfile_delete', 'Delete a temporary file',
    'Removes one temporary file of this token. Only the temporary storage is affected.',
    schema({ tempfile_id: TEMPFILE_ID }, ['tempfile_id']), false, { idempotentHint: true }),
];
export const TEMPFILE_GUIDE = `Temporary storage (tempfile_*, a basic function for all tools)
- To hand over a file from your computer use tempfile_upload and its one-time address, never the content in a tool call. Files belong to your token and are removed after 24 hours. Imports and exports always go through this storage.`;

const WINDOWS = 'On Windows PowerShell use curl.exe.';

export function runTempfileTool(name, args = {}, { tempfiles, tokenId = null, origin = null, prefix }) {
  const def = TEMPFILE_TOOLS.find((t) => t.name === name);
  checkArgs(def, args);
  const address = (secret) => {
    const path = `${prefix}${secret}`;
    const url = origin ? `${origin}${path}` : null;
    return { url, path, shown: url ?? `<address of the suite>${path}` };
  };
  if (name === 'tempfile_upload') {
    const { entry, secret } = tempfiles.announce(tokenId, { name: args.file_name, size: args.size, sha256: args.sha256 });
    const to = address(secret);
    return { data: {
      tempfile_id: entry.tempfile_id, upload_url: to.url, upload_path: to.path, expires_at: entry.expires_at,
      curl: `curl --fail -X PUT --data-binary "@FILE" "${to.shown}"`,
      note: `Replace FILE with the path of the file and run it. ${WINDOWS}`,
    } };
  }
  if (name === 'tempfile_download') {
    const { entry, secret, expiresAt } = tempfiles.ticket(tokenId, args.tempfile_id);
    const to = address(secret);
    return { untrusted: true, source: 'tempfile', data: {
      tempfile_id: entry.tempfile_id, file_name: entry.file_name, size: entry.size, sha256: entry.sha256, ...(entry.redacted && { redacted: true }),
      download_url: to.url, download_path: to.path, expires_at: expiresAt,
      curl: `curl --fail -o "FILE" "${to.shown}"`,
      note: `Replace FILE with where to save it and run it. ${WINDOWS}`,
    } };
  }
  if (name === 'tempfile_list') return { untrusted: true, source: 'tempfile', data: { files: tempfiles.list(tokenId) } };
  tempfiles.remove(tokenId, args.tempfile_id);
  return { data: { tempfile_id: args.tempfile_id, deleted: true } };
}
