import { el } from './dom.js';
import { t } from './i18n.js';
import { createDialogFrame } from './dialog-frame.js';
import { boxedSelect, uiSelect } from './ui-select.js';
import { numberSpinner, parseNumber } from './number-spinner.js';
import { messageBlocks } from './dialog.js';
import { createParkButton } from './park-button.js';
import { N_ } from '../core/i18n.js';
import { gaText } from '../core/knxproj-read.js';
import { isReservedAddress, lineLabel, nextFreeAddress } from '../core/topology.js';

const LEFT = {
  reference: N_('Angaben, die auf andere Teile des Stands verweisen'),
  original: N_('Angaben, die zum Original gehören'),
  doNotCopy: N_('Angaben, die nicht kopiert werden dürfen'),
  file: N_('Angaben, deren Inhalt nicht in den Projektdaten steht'),
  groupAddress: N_('Angaben zu nicht übernommenen Gruppenadressen'),
  slots: N_('Zusatzadressen, die sich nicht zuordnen lassen'),
  schema: N_('Alle übrigen Angaben, weil der Stand ein neueres Schema hat'),
  taken: N_('Die IP-Adresse, die ein anderes Gerät hat'),
  unknown: N_('Angaben, die es in der Applikation mit diesen Einstellungen nicht gibt'),
  '*': N_('Sonstige Angaben'),
};
const SELF_EXPLAINING = new Set(['slots', 'schema', 'taken']);
const APDU = N_('Am Bus gemessene Telegrammlängen');
const PATHS = {
  'IPConfig@MACAddress': N_('MAC-Adresse'),
  'IPConfig@IPAddress': N_('IP-Adresse'),
  'DeviceInstance@UniqueId': N_('Eindeutige Kennung des Geräts'),
  'DeviceInstance@ReadMaxAPDULength': APDU,
  'DeviceInstance@ReadMaxRoutingAPDULength': APDU,
  'DeviceInstance@LastUsedAPDULength': APDU,
  BinaryData: N_('Daten der Hersteller-Software'),
  ParameterInstanceRef: N_('Parameterwerte'),
  ComObjectInstanceRef: N_('Einstellungen von Kommunikationsobjekten'),
  'ComObjectInstanceRef@Links': N_('Verknüpfungen von Kommunikationsobjekten'),
  ModuleInstance: N_('Modulinstanzen'),
};

function leftBlocks(left) {
  const byReason = new Map();
  const unnamed = new Set();
  for (const x of left) {
    const key = LEFT[x.reason] ? x.reason : '*';
    const names = byReason.get(key) ?? new Set();
    byReason.set(key, names);
    if (SELF_EXPLAINING.has(key)) continue;
    if (PATHS[x.path]) names.add(PATHS[x.path]); else unnamed.add(x.path);
  }
  if (!byReason.size) return [];
  const blocks = messageBlocks([{ head: t('Diese Angaben des Geräts wurden nicht übernommen:'), items: [...byReason.keys()].map((key) => t(LEFT[key])), max: Infinity }]);
  const lines = blocks[0].querySelectorAll('li');
  [...byReason.values()].forEach((names, i) => {
    if (names.size) lines[i].append(el('ul', 'msg-list', {}, ...[...names].map((name) => el('li', '', { text: t(name) }))));
  });
  if (unnamed.size) {
    blocks.push(el('details', 'device-restore-details', {}, el('summary', '', { text: t('Technische Namen weiterer Angaben'), tabindex: '0' }),
      el('ul', 'msg-list', {}, ...[...unnamed].map((path) => el('li', '', { text: path })))));
  }
  return blocks;
}

export function restoreReportBlocks(report, style) {
  const ga = (x) => `${gaText(x.full, style)} ${x.name}`.trim();
  const list = (head, items) => (items?.length ? { head, items, max: Infinity } : null);
  const skipped = (reason) => (report.skipped ?? []).filter((x) => x.reason === reason).map(ga);
  const dropped = { serial: report.serial === 'dropped', secure: report.secure === 'dropped' };
  const sending = messageBlocks([list(t('Diese Kommunikationsobjekte senden jetzt auf einer anderen Gruppenadresse – das ändert das Verhalten am Bus:'),
    (report.sending ?? []).map((x) => `${x.com}: ${ga(x.from)} → ${ga(x.to)}`))]);
  sending[0]?.classList.add('device-restore-sending');
  return [...sending, ...messageBlocks([
    list(t('Nicht verknüpft, weil die Gruppenadresse fehlt:'), skipped('missing')),
    list(t('Nicht verknüpft, weil die Gruppenadresse heute einen anderen Datentyp hat:'), skipped('dpt')),
    list(t('Verknüpft, aber die Gruppenadresse heißt heute anders:'),
      (report.renamed ?? []).map((x) => t('{address}: „{from}“ heißt jetzt „{to}“', { address: gaText(x.full, style), from: x.from, to: x.to }))),
    report.space === 'missing' && t('Der Raum des Geräts fehlt im Projekt – das Gerät ist keinem Raum zugeordnet.'),
    report.trade === 'missing' && t('Das Gewerk des Geräts fehlt im Projekt – das Gerät ist keinem Gewerk zugeordnet.'),
    report.segment === 'missing' && t('Das Segment des Geräts fehlt – es liegt jetzt im Hauptsegment.'),
    report.segment === 'otherLine' && t('Das Gerät liegt auf einer anderen Linie – dort liegt es im Hauptsegment.'),
    list(t('Diese Funktionen fehlen, ihre Kanäle sind nicht verbunden:'), (report.functions?.missing ?? []).map((n) => n || t('Ohne Namen'))),
    list(t('Diese Aufgaben zeigten auf das Gerät und sind nicht wieder damit verknüpft:'), (report.todos ?? []).map((n) => n || t('Ohne Beschreibung'))),
    dropped.serial && dropped.secure && t('Das Original ist noch im Projekt: Seriennummer, Secure-Schlüssel und Passwörter wurden nicht übernommen.'),
    dropped.serial && !dropped.secure && t('Das Original ist noch im Projekt: Die Seriennummer wurde nicht übernommen.'),
    !dropped.serial && dropped.secure && t('Das Original ist noch im Projekt: Secure-Schlüssel und Passwörter wurden nicht übernommen.'),
    report.ip === 'taken' && t('Die IP-Einstellungen fehlen: Die feste IP-Adresse hat ein anderes Gerät.'),
    list(t('Tunneladressen haben sich geändert:'), (report.tunnels ?? []).map((x) => {
      const name = x.name || t('Tunnel {n}', { n: x.index + 1 });
      return x.to ? `${name}: ${x.from} → ${x.to}` : t('{name}: {from} → keine Adresse (geparkt oder keine Nummer frei)', { name, from: x.from });
    })),
    list(t('Diese Gruppenadressen haben jetzt einen Schlüssel:'), (report.groupKeys?.added ?? []).filter(Boolean).map(ga)),
    list(t('Diese Gruppenadressen haben keinen Schlüssel mehr:'), (report.groupKeys?.removed ?? []).filter(Boolean).map(ga)),
  ]), ...leftBlocks(report.left ?? []), ...messageBlocks([report.productAdded && t('Das Produkt wurde in den Projektkatalog aufgenommen.')])];
}

const ids = { n: 0 };

export function createDeviceRestoreDialog(host, { title, devices, topology, projectDevices = [], taken, preview, restore, after }) {
  let resolve;
  const result = new Promise((r) => { resolve = r; });
  let closed = false;
  let busy = false;
  let gone = false;
  let failed = '';
  let blocked = '';
  let lines = null;
  let pending = null;
  let zero = false;
  let previewError = '';
  const rejected = new Map();
  const uid = ++ids.n;
  let previewReq = 0;

  const frame = createDialogFrame({ kind: 'info', size: 'm', title, icon: 'file-restore-outline', className: 'form-dialog device-restore', onCancel: () => done(null) });
  const dlg = frame.dialog;

  const deviceSel = uiSelect('project-input project-select device-restore-device', { 'aria-label': t('Gerät aus dem Stand') },
    devices.map((d) => ({ value: d.id, label: [d.address, d.name || d.product].filter(Boolean).join(' '), search: d.product })),
    { search: true, placeholder: t('Gerät wählen'), fitMiddle: true, overhang: false });
  const allLines = topology.areas.flatMap((a) => [`${a.address}.0`, ...a.lines.map((l) => `${a.address}.${l.address}`)]);
  const lineOptions = (list) => list.map((value) => ({ value, label: lineLabel(topology, value, t) }));
  const lineSel = uiSelect('project-input project-select project-address-select', { 'aria-label': t('Linie') },
    [], { placeholder: t('Linie wählen'), fitMiddle: true, overhang: false });
  const lineBox = boxedSelect(lineSel);
  lineBox.classList.add('project-address-select-box');
  const num = numberSpinner({ value: '', min: 0, max: 255, commitDelay: 0, inputClass: 'project-address-num', ariaLabel: t('Teilnehmer') });
  num.input.placeholder = '–';
  const park = createParkButton();

  const links = el('input', 'project-check', { type: 'checkbox' });
  links.checked = true;
  const count = el('span', 'device-restore-count');
  const originalEl = el('div', 'device-restore-original', { text: t('Original noch im Projekt: Seriennummer und Secure-Schlüssel kommen nicht mit.'), hidden: '' });
  const parkedEl = el('div', 'device-restore-parked', { text: t('Ohne Teilnehmer kommt das Gerät geparkt in die Linie, ohne physikalische Adresse.'), hidden: '' });
  const errorEl = el('div', 'device-restore-error', { id: `device-restore-error-${uid}`, role: 'alert', hidden: '' });
  for (const input of [deviceSel, lineSel, num.input]) input.setAttribute('aria-describedby', errorEl.id);

  const checkRow = el('label', 'project-check-row', {}, links, el('span', '', {}, t('Gruppenadressen wiederherstellen, wenn vorhanden und Datentyp gleich'), ' ', count));
  const setLoading = (on) => {
    count.replaceChildren(...(on ? [el('span', 'mdi mdi-loading mdi-spin', { 'aria-hidden': 'true' })] : []));
    if (on) checkRow.setAttribute('aria-busy', 'true'); else checkRow.removeAttribute('aria-busy');
  };
  const field = (label, ...nodes) => el('div', 'form-field', {}, el('span', 'form-label', { text: label }), ...nodes);
  frame.body.append(
    el('div', 'device-restore-cols', {},
      field(t('Gerät aus dem Stand'), boxedSelect(deviceSel)),
      el('span', 'device-restore-arrow mdi mdi-arrow-right', { 'aria-hidden': 'true' }),
      el('div', 'form-field', { role: 'group', 'aria-labelledby': `device-restore-target-${uid}` },
        el('span', 'form-label', { id: `device-restore-target-${uid}`, text: t('Ziel im Projekt') }),
        el('div', 'project-address is-fill', {}, lineBox, el('span', 'project-address-dot', { text: '.' }), num.element, park.element))),
    el('div', 'device-restore-notes', {}, parkedEl, errorEl, originalEl),
    checkRow);
  const ok = el('button', 'msg-btn is-primary', { type: 'button', text: t('Zurückholen') });
  const cancel = el('button', 'msg-btn is-cancel', { type: 'button', text: t('Abbrechen') });
  frame.setButtons([ok, cancel]);

  const current = () => devices.find((d) => d.id === deviceSel.value) ?? null;
  function target() {
    const text = num.input.value.trim();
    const n = parseNumber(text);
    const line = lineSel.value;
    if (text && (n === null || n > 255)) return { line, address: null, invalid: t('Ungültiger Teilnehmer (0 bis 255).') };
    if (!line || !text) return { line, address: null, invalid: '' };
    const address = `${line}.${n}`;
    if (isReservedAddress(address)) return { line, address, invalid: t('{address} ist reserviert: der Editor nutzt sie für seine Routing-Verbindung.', { address }) };
    const name = taken(address);
    if (name) return { line, address, invalid: t('{address} ist schon vergeben ({name}).', { address, name }) };
    return { line, address, invalid: rejected.get(address) ?? rejected.get(`${deviceSel.value}|${address}`) ?? '' };
  }
  function check() {
    const { line, invalid } = target();
    const noMedium = lines?.length === 0 ? t('Keine Linie des Projekts passt zum Medium des Geräts.') : '';
    const message = gone ? t('Der Sicherungsstand ist nicht mehr geöffnet. Bitte den Dialog schließen und „Gerät zurückholen …“ erneut wählen.')
      : !devices.length ? t('Dieser Stand enthält kein Gerät, das sich zurückholen lässt.') : blocked || previewError || noMedium || invalid || failed;
    if (errorEl.textContent !== message) errorEl.textContent = message;
    errorEl.hidden = !message;
    num.element.classList.toggle('is-invalid', !!invalid);
    if (invalid) num.element.title = invalid; else num.element.removeAttribute('title');
    num.input.setAttribute('aria-invalid', String(!!invalid));
    const dev = current();
    const locked = busy || gone || !dev || !!blocked || !!previewError;
    lineSel.disabled = busy || !dev || !!previewError || lines?.length === 0;
    num.input.disabled = busy || !dev;
    num.sync();
    const empty = num.input.value.trim() === '';
    const noLine = empty && !line;
    park.update({ empty, name: t('Ziel im Projekt'), noLine, disabled: locked || noLine });
    parkedEl.hidden = !!message || locked || !line || !empty;
    ok.disabled = locked || !line || !!invalid;
  }
  function freeNumber(line) {
    const refused = [...rejected.keys()].map((key) => key.split('|')).filter((x) => x.length === 1 || x[0] === deviceSel.value).map((x) => x.at(-1));
    if (zero && !line.startsWith('0.')) {
      const address = `${line}.0`;
      return taken(address) || refused.includes(address) ? null : '0';
    }
    return nextFreeAddress([...projectDevices, ...refused.map((address) => ({ address }))], line)?.split('.')[2] ?? null;
  }
  function onPark() {
    failed = '';
    let value = '';
    if (!num.input.value.trim()) {
      const line = lineSel.value;
      value = freeNumber(line);
      if (value === null) {
        failed = zero && !line.startsWith('0.') ? t('Teilnehmer 0 der Linie {line} ist schon vergeben – ein Koppler braucht ihn.', { line })
          : t('Linie {line} hat keine freie Adresse.', { line });
        value = '';
      }
    }
    num.set(value);
    check();
  }

  function fail(e) {
    if (e?.status === 410) gone = true;
    else failed = String(e?.message ?? e);
  }
  function applyPreview(p) {
    setLoading(false);
    count.textContent = p.total ? t('({possible} von {total} möglich)', { possible: p.possible, total: p.total }) : t('(keine Verknüpfungen)');
    originalEl.hidden = !p.originalPresent;
    blocked = p.blocked ? p.message || t('Dieses Gerät lässt sich nicht zurückholen.') : '';
    zero = !!p.zero;
    lines = p.lines ?? [];
    const wanted = lineSel.value;
    lineSel.setOptions(lineOptions(lines));
    lineSel.value = wanted;
    check();
  }
  function previewFailed(e) {
    setLoading(false);
    if (e?.status === 410) gone = true;
    else previewError = String(e?.message ?? e);
    check();
  }
  async function showPreview() {
    const req = ++previewReq;
    const dev = current();
    count.textContent = '';
    originalEl.hidden = true;
    if (!dev) return;
    setLoading(true);
    let apply;
    try {
      const p = await preview(dev.id);
      apply = () => applyPreview(p);
    } catch (e) {
      apply = () => previewFailed(e);
    }
    if (closed || req !== previewReq) return;
    if (busy) pending = apply; else apply();
  }
  function pickDevice() {
    const dev = current();
    lines = null;
    zero = !!dev?.address?.endsWith('.0');
    previewError = '';
    lineSel.setOptions(lineOptions(dev ? allLines : []));
    lineSel.value = dev?.line ?? '';
    num.set(dev?.address ? dev.address.split('.')[2] : '');
    if (target().invalid) num.set('');
    failed = '';
    blocked = '';
    check();
    showPreview();
  }

  const done = (v) => {
    if (closed) return;
    closed = true;
    for (const sel of [deviceSel, lineSel]) sel.uiSelect.destroy();
    frame.close();
    resolve(v);
  };
  function setBusy(on) {
    busy = on;
    frame.setLocked(on);
    deviceSel.disabled = on;
    links.disabled = on;
    cancel.disabled = on;
    check();
    if (on) return;
    const apply = pending;
    pending = null;
    apply?.();
  }
  async function submit() {
    if (busy) return;
    check();
    if (ok.disabled) return;
    const { line, address } = target();
    const dev = current().id;
    failed = '';
    setBusy(true);
    try {
      const out = await restore(dev, { ...(address ? { address } : { line }), links: links.checked });
      try { await after?.(); } catch { }
      done({ ...out, address, line });
    } catch (e) {
      if (address && e?.status === 409 && (e.data?.device || e.data?.code === 'addressReserved')) rejected.set(address, String(e.message));
      else if (address && e?.status === 409 && (e.data?.code === 'couplerAddress' || e.data?.code === 'participantZero')) rejected.set(`${dev}|${address}`, String(e.message));
      else fail(e);
      setBusy(false);
      num.input.focus();
    }
  }

  const edited = () => { failed = ''; check(); };
  deviceSel.addEventListener('change', pickDevice);
  lineSel.addEventListener('change', edited);
  num.element.addEventListener('input', edited);
  park.element.addEventListener('click', onPark);
  ok.addEventListener('click', submit);
  cancel.addEventListener('click', () => done(null));

  frame.open(host);
  pickDevice();
  deviceSel.focus();

  return { result, element: dlg, destroy: () => done(null) };
}
