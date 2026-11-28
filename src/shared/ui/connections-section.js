import { el } from './dom.js';
import { t } from './i18n.js';
import { askForm } from './form-dialog.js';
import { ask } from './dialog.js';
import { KNXIP_PORT } from '../core/knxip.js';
import { tunnelSecure, secureText, createLivePoll } from './connection-select.js';
import { SECURE_BADGE_CLS } from './secure-shield.js';
import { isNoMoreConnections, NO_MORE_CONNECTIONS_TEXT } from '../core/bus-status-text.js';

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

export function connectionProblem(v) {
  const ip = String(v.ip ?? '').trim();
  const port = String(v.port ?? '').trim();
  if (!IPV4.test(ip)) return t('Ungültige IP-Adresse: {detail}', { detail: ip });
  if (!(/^\d+$/.test(port) && Number(port) >= 1 && Number(port) <= 65535)) return t('Ungültiger Port: {detail}', { detail: port });
  return '';
}

const protocolName = (p) => (p === 'tcp' ? t('TCP') : t('UDP'));

function attemptWhy(a) {
  if (a.code === 'timeout') return t('keine Antwort (Zeitüberschreitung)');
  if (a.code === 'status') {
    if (isNoMoreConnections(a.code, a.detail)) return t(NO_MORE_CONNECTIONS_TEXT, { detail: a.detail });
    return a.detail === 'E_CONNECTION_TYPE' ? t('Das Gerät lehnt ungesicherte Tunnel ab – vermutlich KNX IP Secure; Passwort angeben.') : t('vom Gerät abgelehnt: {detail}', { detail: a.detail });
  }
  if (a.code === 'secureLogin' && a.detail === 'allUsers') return t('Passwort falsch für alle Benutzer 1–9.');
  if (a.code === 'secureLogin') return t('Das Gerät lehnt das Passwort ab (gesicherter Tunnel).');
  if (a.code === 'secureServer') return t('Das Gerät weist sich nicht mit dem erwarteten Authentifizierungscode aus.');
  if (a.code === 'secureSession') return t('Gesicherte Sitzung abgelehnt: {detail}', { detail: a.detail ?? '' });
  if (a.code === 'passwordRequired') {
    return a.detail === 'rejected' ? t('Der gefundene Zugang wurde abgelehnt – Passwort für den Test eingeben und erneut testen.') : t('Für diesen gesicherten Tunnel wurde kein Zugang gefunden – Passwort für den Test eingeben und erneut testen.');
  }
  if (a.code === 'secureNeedsTcp') return t('Der Tunnel ist gesichert (KNX IP Secure) und geht nur über TCP – Protokoll auf TCP oder Automatisch stellen.');
  if (a.code === 'invalid') return t('Ungültige Eingabe.');
  if (a.detail === 'closedAfterLogin') return t('Anmeldung erfolgreich, aber das Gerät hat die Verbindung beim Tunnelaufbau geschlossen.');
  if (a.protocol === 'tcp' && a.detail === 'closedByDevice') return t('TCP-Verbindung vom Gerät sofort geschlossen.');
  if (a.protocol === 'tcp' && (a.detail === 'closed' || /ECONNREFUSED|ECONNRESET/.test(a.detail ?? ''))) return t('TCP-Port geschlossen: Das Gerät nimmt keine TCP-Verbindung an.');
  return t('nicht erreichbar: {detail}', { detail: a.detail ?? '' });
}

export function capabilitiesText(c) {
  if (!c) return '';
  if (c.secure) return t('Gesicherter Tunnel (KNX IP Secure), nur TCP');
  return c.tcp ? t('Ungesichert, UDP und TCP') : t('Ungesichert, nur UDP');
}
const SOURCE_NAMES = { keyring: () => t('Schlüsselbund'), project: () => t('Projekt'), dialog: () => t('Eingabe') };

export function testText(r) {
  const cap = r.capabilities ? ` ${t('Gerät: {caps}.', { caps: capabilitiesText(r.capabilities) })}` : '';
  if (r.ok && r.secure) {
    const from = SOURCE_NAMES[r.source] ? ` ${t('Zugang: {source}.', { source: SOURCE_NAMES[r.source]() })}` : '';
    const who = r.user === 1 ? ` ${t('Benutzer 1 = Verwaltung.')}` : r.user > 1 ? ` ${t('Benutzer {user} = Tunnel-Platz {slot}.', { user: r.user, slot: r.user - 1 })}` : '';
    return t('Gesicherte Verbindung hergestellt über {protocol} ({ms} ms).', { protocol: protocolName(r.protocol), ms: r.ms }) + from + who + cap;
  }
  if (r.ok) return t('Verbindung hergestellt über {protocol} ({ms} ms).', { protocol: protocolName(r.protocol), ms: r.ms }) + cap;
  const tried = (r.attempts ?? []).filter((a) => !a.ok && !a.secure);
  let why;
  if (r.code !== 'passwordRequired' && tried.length > 1) {
    why = tried.map((a) => `${protocolName(a.protocol)}: ${attemptWhy(a)}`).join('; ');
    if (r.code === 'secureSession') why += `; ${attemptWhy({ protocol: r.protocol, code: r.code, detail: r.detail })}`;
  } else why = attemptWhy({ protocol: r.protocol, code: r.code, detail: r.detail });
  return t('Verbindung fehlgeschlagen: {why}', { why }) + cap;
}

export function renderConnectionsSection(ctx, { sectionHead }) {
  const api = () => ctx.config.api.diagnostics.connections;
  const list = el('div', 'settings-connections-list', { role: 'list' });
  const state = { items: [], loaded: false, error: '', secure: new Set() };

  function draw() {
    if (state.error) { list.replaceChildren(el('p', 'settings-hint is-error', { text: state.error })); return; }
    if (!state.items.length) {
      list.replaceChildren(el('p', 'settings-hint', { 'data-empty': 'connections', text: state.loaded ? t('Noch keine eigenen Tunnel angelegt.') : t('Tunnel werden gelesen …') }));
      return;
    }
    list.replaceChildren(...state.items.map((c) => {
      const edit = el('button', 'tool-btn icon-only', { type: 'button', 'data-action': 'edit-connection', title: t('Tunnel bearbeiten'), 'aria-label': t('Tunnel bearbeiten') }, el('span', 'mdi mdi-pencil-outline'));
      const del = el('button', 'tool-btn icon-only', { type: 'button', 'data-action': 'remove-connection', title: t('Tunnel löschen'), 'aria-label': t('Tunnel löschen') }, el('span', 'mdi mdi-delete-outline'));
      edit.addEventListener('click', () => editConnection(c));
      del.addEventListener('click', () => removeConnection(c));
      return el('div', 'settings-connection', { role: 'listitem', 'data-connection': c.id },
        state.secure.has(`${c.ip}:${c.port}`)
          ? el('span', `mdi mdi-pencil-box-outline settings-connection-icon ${SECURE_BADGE_CLS}`, { title: secureText('tunnel'), 'aria-label': secureText('tunnel') })
          : el('span', 'mdi mdi-pencil-box-outline settings-connection-icon', { 'aria-hidden': 'true' }),
        el('span', 'settings-connection-name', { text: c.name }),
        el('span', 'settings-connection-endpoint', { text: `${c.ip}:${c.port}` }),
        c.protocol === 'udp' || c.protocol === 'tcp' ? el('span', 'settings-connection-protocol', { text: c.protocol === 'tcp' ? t('TCP') : t('UDP'), title: t('Protokoll') }) : null,
        c.nat ? el('span', 'settings-connection-nat', { text: t('NAT'), title: t('NAT-Modus') }) : null,
        edit, del);
    }));
  }

  async function load({ quiet = false } = {}) {
    const before = JSON.stringify([state.items, [...state.secure]]);
    try { state.items = await api().list(); state.error = ''; } catch (e) { if (quiet) return; state.error = e?.message ?? String(e); }
    try {
      const devices = (await ctx.config.api.diagnostics.state?.())?.result?.devices ?? [];
      state.secure = new Set(devices.filter((d) => d.control && tunnelSecure(d)).map((d) => `${d.control.ip}:${d.control.port}`));
    } catch { state.secure = new Set(); }
    state.loaded = true;
    if (quiet && before === JSON.stringify([state.items, [...state.secure]])) return;
    draw();
  }
  async function reload() {
    await load();
    ctx.connectionSelect?.refresh?.();
  }

  async function askTestPassword(v, wrong) {
    const r = await askForm({
      title: t('Passwort für gesicherten Tunnel'), okLabel: t('OK'), icon: 'lock-outline',
      fields: [{ key: 'password', label: t('Passwort'), type: 'password', value: '', required: true }],
      note: t('Gerät {ip}:{port}. Das Passwort gilt nur für diesen Test und wird nicht gespeichert.', { ip: v.ip.trim(), port: Number(v.port) }),
      error: wrong ? t('Passwort falsch – bitte erneut eingeben') : '',
    });
    return r ? String(r.password ?? '') : null;
  }

  async function runTest(v) {
    let pw = '';
    for (;;) {
      const r = await api().test({ ip: v.ip.trim(), port: Number(v.port), protocol: v.protocol, nat: v.nat === true, ...(pw && { password: pw }) });
      if (r.code === 'passwordRequired' || (pw && r.code === 'secureLogin')) {
        pw = await askTestPassword(v, !!pw);
        if (pw === null) return { ok: false, neutral: true, text: t('Test abgebrochen') };
        continue;
      }
      return { ok: !!r.ok, text: testText(r) };
    }
  }

  async function editConnection(existing = null) {
    const v = await askForm({
      title: existing ? t('Tunnel bearbeiten') : t('Tunnel hinzufügen'), okLabel: existing ? t('Speichern') : t('Hinzufügen'), icon: 'pencil-box-outline',
      fields: [
        { key: 'name', label: t('Name'), value: existing?.name ?? '', required: true },
        { key: 'ip', label: t('IP-Adresse'), value: existing?.ip ?? '', required: true, placeholder: '192.168.1.2' },
        { key: 'port', label: t('Port'), value: String(existing?.port ?? KNXIP_PORT), required: true },
        { key: 'protocol', label: t('Protokoll'), type: 'select', value: existing?.protocol ?? 'auto', options: [{ value: 'auto', label: t('Automatisch') }, { value: 'udp', label: t('UDP') }, { value: 'tcp', label: t('TCP') }] },
        { key: 'nat', label: t('NAT-Modus verwenden'), type: 'checkbox', value: existing?.nat === true },
      ],
      note: t('NAT-Modus: für Verbindungen über einen Router mit Adressumsetzung (z. B. über das Internet oder aus einem Container) – das Gerät antwortet an die Absenderadresse statt an eine mitgeschickte Adresse.'),
      validate: connectionProblem,
      test: typeof api().test === 'function' ? { label: t('Verbindung testen'), run: (v) => runTest(v) } : null,
    });
    if (!v) return;
    const body = { name: v.name.trim(), ip: v.ip.trim(), port: Number(v.port), nat: v.nat === true, protocol: v.protocol };
    try {
      if (existing) await api().update(existing.id, body); else await api().add(body);
      ctx.setStatus?.(t('Gespeichert.'));
    } catch (e) { ctx.setStatus?.(e?.message ?? String(e), true); }
    await reload();
  }

  async function removeConnection(c) {
    const yes = await ask(t('Tunnel „{name}“ endgültig löschen?', { name: c.name }), { title: t('Tunnel löschen'), kind: 'danger', icon: 'alert-outline', buttons: [{ label: t('Löschen'), value: true, danger: true }, { label: t('Abbrechen'), value: false, primary: true }] });
    if (!yes) return;
    try { await api().remove(c.id); } catch (e) { ctx.setStatus?.(e?.message ?? String(e), true); }
    await reload();
  }

  const add = el('button', 'tool-btn', { type: 'button', 'data-action': 'add-connection', title: t('Eigenen Tunnel hinzufügen') }, el('span', 'mdi mdi-plus'), el('span', '', { text: t('Tunnel hinzufügen') }));
  add.addEventListener('click', () => editConnection());
  draw();
  load();
  let first = true;
  const follow = createLivePoll(async () => {
    if (first) { first = false; return; }
    if (!list.isConnected) { follow.stop(); return; }
    await load({ quiet: true });
  }, () => 3000);
  follow.start();
  return el('section', 'settings-section settings-connections', { 'data-section': 'connections' },
    sectionHead('pencil-box-outline', t('Eigene Tunnel'), add),
    el('p', 'settings-hint', { text: t('Tunnel, die zusätzlich zu den gefundenen zur Auswahl stehen – etwa für Geräte in einem anderen Netz.') }),
    list);
}
