import { McpError, INVALID_PARAMS, assertToken } from '../../../shared/server/mcp/protocol.js';
import { mcpTitledTools, mcpTitleLang } from '../../../shared/core/mcp-levels.js';
import { EDITOR_ACTIONS } from './actions.js';
import { createI18n } from '../../../shared/core/i18n.js';
import { createEditorTools } from './tools.js';
import { createMcpPolicy } from './policy.js';
import { callContext } from './lease.js';
import { ToolError, LOCKED } from './ids.js';

const RELOCKED = 'The project was closed or locked while or after this request ran. Read it again.';

const GUIDE = `OpenKNX Editor (tools editor_*)
- Identifiers: project name or id, individual address "1.1.5", group object number.
- Group addresses: wherever exactly one group address is meant (editor_ga_get, editor_link_update address/to, functions, test elements, diagnose_* read and send) all three notations of the same address work, whatever style the project uses: "1/2/3" (three-level) = "1/515" (two-level) = "2563" (free). Answers use the notation of the project. Exception: where an address or a group can be meant (editor_ga_update/_move/_copy/_delete, range of editor_ga_list) and when creating (editor_ga_create) use the notation of the project, because "1/2" is a middle group in a three-level project.
- Across many devices use editor_device_params_search and editor_application_outdated_list, for free addresses editor_topology_free_list, instead of one call per device.
- Parameters: what belongs to the application program is the same on every device with the same application id. Read editor_application_params_get (text, type, limits, options, default, conditions; if total is very large, first pages_only, then only the pages you need with page, each once) and the help you need (editor_application_help_get, by help_id) before you judge or change parameters, once per application id, and keep them (with project; without it they come from the global catalog); do not read them again for the next device. editor_device_params_get gives only the values of one device and its application id; on modules, template names the id used in the description.
- Some pages have buttons (buttons of editor_device_params_get with page): editor_device_params_button presses one. It runs at once, without force, also when links are lost; the answer lists all changed parameters and group objects. Check them and take an unwanted result back with editor_history_undo. Buttons with online: true work on the real device: editor_device_params_button_online, see "Acting on the real bus".
- A group object is missing on a device: editor_device_com_explain tells which parameter shows it.
- Read first, then change. editor_project_get, editor_device_get and editor_ga_get return "state".
- Changing a project needs a lease: editor_edit_begin (pass the state you based your decision on as based_on), then the changing tools with lease_id, then editor_edit_end. While you hold the lease, the windows of the user are read-only: keep it short.
- The lease has no time limit: it lasts until you call editor_edit_end, the user takes the editing over in a window, the project is closed or locked, or your token is revoked. Always end it as soon as you are done. If the user took it over, read again and start over.
- Your changes appear in the undo history of the user, one step per changing call. editor_history_list shows it; editor_history_undo and _redo (with lease_id) take back and restore your own latest steps, never those of the user. Project files (editor_attachment_create, _delete) are the exception: they are not in the undo history.
- Changing tools run at once unless there is something to warn about (for example linked devices that need a download, lost group keys, overwritten data): then nothing is changed and the answer holds it and force. After the user agreed call again with the same arguments and force.
- editor_project_create, editor_project_copy, editor_project_open, editor_backup_create, editor_online_catalog_download and editor_global_catalog_import need no lease.
- Bundle instead of many single calls: editor_device_create takes devices (up to 100), editor_device_params_update up to 500 changes (each may name its page), editor_device_com_update takes objects (up to 500), editor_link_update and editor_ga_create up to 500.
- Larger work, in this order: topology, buildings, group addresses (many: by file, editor_ga_export as a template, tempfile_download, edit, tempfile_upload, editor_ga_import), products, devices (with space and address), then all parameters, then group object settings, links last (parameters show and hide group objects).
- Copying settings to another device of the same application: editor_device_params_get with changed_only gives the changes for editor_device_params_update; editor_device_get with changed_only the group object settings for objects of editor_device_com_update (pass coms as objects).
- Products: editor_catalog_* is the catalog of one project, editor_global_catalog_* the catalog of this installation; editor_device_create takes from both. New ones come from an online source (editor_online_catalog_search, _download into the global catalog), from your own .knxprod (tempfile_upload, editor_global_catalog_import) or from the catalog of another open, unencrypted project (editor_global_catalog_import with project and product_id). editor_global_catalog_adopt puts a product into a project without adding a device (for example before an application update). If a search says the index of the online catalog is missing, the user has to update it once in the editor (dialog "Online catalog").
- For an import upload the file with tempfile_upload first, fetch an export with tempfile_download.
- You can only work on open projects (editor_project_list: open false means not open): the user opens a project in the editor, projects you create or copy are open, and editor_project_open opens one if the user allows that function. A project is closed again when the user closes or locks it.
- Encrypted projects: only open ones can be used. The user opens it, or editor_project_open if allowed. Ask the user for the password only for that tool; never guess it, and never write it into files, notes or project texts. No other tool takes passwords, and nothing returns one.

Acting on the real bus (diagnose_groupmonitor_write, editor_device_blink, editor_test_run, editor_device_params_button_online, editor_device_program, editor_device_unload, editor_device_restart)
- These act on the real KNX installation: values switch real actuators, programming changes real devices. Check project, connection, device and group address first and ask the user when in doubt.
- editor_test_run sends on the real bus and runs as a job.
- editor_device_params_button_online runs the script of an online button against the real device, at once and without force, as a job that borrows the editing lock itself (end your own lease first). At the end editor_job_get lists all changed parameters and group objects like editor_device_params_button; complete: false means the script did not reach its end, what it had set is saved all the same: tell the user. Never repeat a run on your own, its device commands would be sent again. editor_history_undo takes back only the project, never the device.
- editor_device_restart restarts a device at once (no job, no force); the restart is sent, not confirmed.
- editor_device_program and editor_device_unload (unloading is not destructive, the device can be programmed again) start a job at once; only with a warning (coupler or router, overwrite_address, address removed) nothing is sent and the answer holds it and force (see "Confirming with force"). These tools borrow the editing lock themselves: end your own lease (editor_edit_end) first.
- Jobs: poll editor_job_get; when its state is waiting_for_confirmation, tell the user the question and answer with editor_job_answer. Do not decide for the user. editor_job_cancel stops a running job; cancelling a download that already changed the device can leave it unloaded.`;

export function createEditorMcp({ projects, settings, services = {}, tokens = null, createTools = createEditorTools }) {
  const policy = createMcpPolicy({ settings, access: tokens?.access ?? null });
  const editorTools = createTools({ projects, canOpen: () => policy.current().allowed.has('editor_project_open'), services: { ...services, mayExport: () => policy.current().allowed.has('editor_ga_export'), mayDownloadAttachment: () => policy.current().allowed.has('editor_attachment_download'), mayReadCatalog: () => policy.current().allowed.has('editor_catalog_get'), mayReadGlobalCatalog: () => policy.current().allowed.has('editor_global_catalog_get') }, settingCharset });
  const tails = { read: Promise.resolve(), bus: Promise.resolve(), application: Promise.resolve() };
  tokens?.onRevoke?.((id) => editorTools.revoke?.(id));
  policy.access.register('editor', { tools: () => editorTools.list });
  tokens?.access?.onChange(({ active }) => { if (!active) for (const t of tokens.list?.().tokens ?? []) editorTools.revoke?.(t.id); });
  projects.onProjectLock?.((prj) => editorTools.lockProject?.(prj));

  function settingCharset() {
    try { return settings.getSettings().charset; } catch { return undefined; }
  }

  const enabled = () => policy.current().enabled;

  function assertOpen(seen) {
    for (const [prj, epoch] of seen) {
      let locked;
      try { locked = projects.lockState(prj).locked; } catch { locked = true; }
      if (locked) throw new ToolError(LOCKED, { failed: true });
      if ((projects.lockEpoch?.(prj) ?? 0) !== epoch) throw new ToolError(RELOCKED, { failed: true });
    }
  }

  const current = () => policy.current(editorTools.live?.());

  function tools({ all = false } = {}) {
    const { allowed } = current();
    return mcpTitledTools(editorTools.list.filter((t) => all || allowed.has(t.name)), createI18n(mcpTitleLang(language())).t);
  }

  function language() {
    try { return settings.getSettings().lang ?? ''; } catch { return ''; }
  }

  function call(name, args = {}, context = {}) {
    const assertAllowed = () => {
      assertToken(context);
      const p = current();
      if (!p.enabled || !p.allowed.has(name) || !editorTools.list.some((t) => t.name === name)) throw new McpError(INVALID_PARAMS, `Unknown tool: ${name}`);
    };
    const run = (seen) => {
      assertAllowed();
      return callContext.run({ token: context.token ?? null, seen, assertAllowed }, () => editorTools.run(name, args));
    };
    const exec = async () => {
      const seen = new Map();
      try {
        const value = await run(seen);
        assertOpen(seen);
        return value;
      } catch (e) {
        assertOpen(seen);
        throw e;
      }
    };
    const queue = editorTools.list.find((t) => t.name === name)?.queue ?? 'read';
    if (queue === 'none') return Promise.resolve().then(exec);
    const result = tails[queue].then(exec);
    tails[queue] = result.then(() => undefined, () => undefined);
    return result;
  }

  const guide = () => GUIDE;

  function info() {
    const { allowed } = policy.current();
    return { allowedActions: EDITOR_ACTIONS.names.filter((n) => allowed.has(n)) };
  }

  return { enabled, tools, call, info, guide };
}
