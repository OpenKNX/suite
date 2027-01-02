import { N_, format } from '../../core/i18n.js';
import { isSettingsBackupValue } from '../../core/settings-backup.js';
import { MCP_HEADER } from '../access/gateway.js';
import { loopbackNameRefusal } from '../access/host-guard.js';

export const SETTINGS_BACKUP_PATH = '/api/settings-backup';
export const SETTINGS_BACKUP_BODY_LIMIT = 64 * 1024;
const METHODS = { '': ['GET', 'HEAD', 'PUT'], '/run': ['POST'], '/folders': ['POST'] };
const HEADERS = { 'Cache-Control': 'no-store' };

const INVALID = N_('Ungültiger Wert.');
const INVALID_PASSWORD = N_('Das Passwort braucht 8 bis 64 Zeichen, ohne Umlaute.');
const TEXTS = {
  folder: N_('Bitte zuerst einen Ordner für die Sicherung wählen.'),
  password: N_('Bitte zuerst ein Passwort für die Sicherung festlegen.'),
  unreadable: N_('Die Einstellung der Sicherung ist gerade nicht lesbar. Bitte später erneut versuchen.'),
  writeFailed: N_('Die Einstellung der Sicherung konnte nicht gespeichert werden.'),
  missing: N_('Diesen Ordner gibt es nicht.'),
  notAbsolute: N_('Bitte den vollständigen Pfad des Ordners angeben.'),
  network: N_('Netzwerkadressen sind hier nicht möglich. Bitte den Ordner zuerst im Betriebssystem einbinden.'),
  notWritable: N_('In diesen Ordner kann nicht geschrieben werden.'),
  insideData: N_('Der Ordner darf nicht im Datenordner liegen und ihn nicht enthalten.'),
  unreachable: N_('Der Ordner ist nicht erreichbar.'),
  method: N_('Diese Methode ist hier nicht erlaubt'),
  mcpForbidden: 'Forbidden: not available with an MCP token.',
};

const BODY_ERRORS = {
  badJson: [400, N_('Ungültiges JSON.')],
  tooLarge: [413, N_('Die Anfrage ist zu groß.')],
  contentType: [415, N_('Nur JSON (Content-Type application/json) wird angenommen.')],
};
export const bodyError = (code) => Object.assign(new Error(code), { name: 'SettingsBackupBodyError', code });
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function settingsBackupSub(pathname, base = SETTINGS_BACKUP_PATH) {
  if (!String(pathname).startsWith(base)) return null;
  const sub = pathname.slice(base.length);
  return Object.hasOwn(METHODS, sub) ? sub : null;
}

export const flatFailure = ({ code, text, params, field }, t) => ({ error: t(text, params ?? undefined), code, ...(field && { field }) });
export const nestedFailure = ({ code, text, params, field }) => ({ error: { code, text, params: params ?? null, msg: format(text, params ?? undefined), ...(field && { field }) } });

export function createSettingsBackupHttp({ store, runner, folders, log = () => {}, localOnly = false }) {
  const refuse = (status, code, { field, text = TEXTS[code], params = null, headers } = {}) => ({ status, headers: { ...HEADERS, ...headers }, error: { code, text, params, ...(field && { field }) } });
  const answer = (status, body) => ({ status, headers: HEADERS, body });
  const view = () => ({ settings: store.get(), status: runner.status() });

  function failed(e) {
    if (e?.name === 'SettingsBackupError') {
      if (e.code === 'unreadable') return refuse(409, 'unreadable');
      return refuse(400, e.code, { field: e.field, text: e.code === 'invalid' ? (e.field === 'password' ? INVALID_PASSWORD : INVALID) : TEXTS[e.code] });
    }
    log(`Error: restore point settings could not be saved (${e?.code ?? e?.name ?? 'unknown'})`);
    return refuse(500, 'writeFailed');
  }

  let order = Promise.resolve();
  async function change(patch) {
    try {
      const dir = patch?.dir;
      if (dir && isSettingsBackupValue('dir', dir) && dir !== store.get().dir) {
        const r = await runner.checkTarget(dir);
        if (!r.ok) return refuse(400, TEXTS[r.code] ? r.code : 'unreachable', { field: 'dir' });
      }
      return answer(200, { settings: store.update(patch), status: runner.status() });
    } catch (e) { return failed(e); }
  }
  function put(patch) {
    if (patch?.dir === undefined) return change(patch);
    const result = order.then(() => change(patch));
    order = result;
    return result;
  }

  function run() {
    const code = runner.refusal();
    if (code) return refuse(code === 'unreadable' ? 409 : 400, code);
    void runner.run({ force: true });
    return answer(202, view());
  }

  async function browse(path) {
    try { return answer(200, await folders.list(path)); } catch (e) {
      if (e?.name === 'LocalFolderError') return refuse(e.status, e.code, { text: e.text, params: e.params });
      throw e;
    }
  }

  async function handle({ method, sub, headers = {}, network = false, body }) {
    if (headers[MCP_HEADER] !== undefined) return refuse(403, 'mcpForbidden');
    if (!METHODS[sub].includes(method)) return refuse(405, 'method', { headers: { Allow: METHODS[sub].join(', ') } });
    if (sub === '/folders') {
      const foreign = loopbackNameRefusal(headers, { localOnly: typeof localOnly === 'function' ? localOnly() : localOnly, network });
      if (foreign) return refuse(foreign.status, foreign.code, { text: foreign.text });
    }
    if (sub === '/folders' || method === 'PUT') {
      let value;
      try { value = await body(); } catch (e) {
        if (e?.name !== 'SettingsBackupBodyError') throw e;
        const [status, text] = BODY_ERRORS[e.code];
        return refuse(status, e.code, { text, ...(status === 413 && { headers: { Connection: 'close' } }) });
      }
      if (!isObject(value)) return refuse(400, 'invalid', { text: INVALID });
      return sub === '/folders' ? browse(value.path) : put(value);
    }
    try { return sub === '/run' ? run() : answer(200, view()); } catch (e) { return failed(e); }
  }

  return { handle };
}
