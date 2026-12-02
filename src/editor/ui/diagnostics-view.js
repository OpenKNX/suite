import { el, NO_AUTOFILL } from '../../shared/ui/dom.js';
import { diagKeyOf } from '../../shared/ui/routes.js';
import { t, locale, uiLang } from '../../shared/ui/i18n.js';
import { N_ } from '../../shared/core/i18n.js';
import { statusTextKey } from '../../shared/core/bus-status-text.js';
import { createColumnTable, columnState } from '../../shared/ui/column-table.js';
import { dsec, emptyNote } from '../../shared/ui/props-panel.js';
import { createViewFrame } from '../../shared/ui/side-nav.js';
import { uiSelect, createUiSelect } from '../../shared/ui/ui-select.js';
import { createGaInput } from '../../shared/ui/ga-input.js';
import { createSearchBox } from '../../shared/ui/search-box.js';
import { createContextMenu } from '../../shared/ui/context-menu.js';
import { suggestFilter, SUGGEST_GA_FIELDS } from '../../shared/ui/dialog-search.js';
import { compileQuery } from '../../shared/core/search-query.js';
import { GROUP_FIELDS, BUS_FIELDS } from '../../shared/ui/monitor-search-fields.js';
import { createMonitorConnectionSelect } from './monitor-connection-select.js';
import { createToolMenu } from '../../shared/ui/tool-menu.js';
import { createDptInput, dptValueChars, weekdayOf } from './dpt-input.js';
import { createDimKeys, dimKind } from './dim-keys.js';
import { directValues } from '../../shared/ui/dpt-direct-values.js';
import { dptCodable } from '../core/dpt-codec.js';
import { openWriteValueDialog } from './write-value-dialog.js';
import { isLocked } from '../../shared/ui/project-transfer.js';
import { iaText } from '../../shared/core/knxip.js';
import { parseGroupAddress } from '../../shared/core/cemi.js';
import { encodeDpt } from '../core/dpt-codec.js';
import { normalizeDpt, specDpts, dptInfo, koSizeOf, dptFitsBits, gaSizeBits } from '../../shared/core/dpt-spec.js';
import { monitorNames, gaAddressText, telegramValue, telegramInfo, dptLabel, rawText, dateTimeFlags } from '../core/group-monitor.js';
import { recentGas, rememberGa, suggestItems } from './recent-gas.js';
import { createLastValues } from './last-values.js';
import { createRing } from '../core/ring-buffer.js';
import { monitorNavIndex, pageRows, scrollTopFor } from './monitor-nav.js';
import { NAV_IDLE_MS } from '../../shared/ui/table-keys.js';
import { createTableSelection } from '../../shared/ui/table-select.js';
import { inField, isSelectAll } from '../../shared/ui/keys.js';
import { saveBlob } from '../../shared/ui/catalog-view.js';
import { toCsv, toEtsXml, exportFileName } from '../core/monitor-export.js';
import { createLiveOrder } from '../core/live-order.js';
import { DEFAULT_MAX_TELEGRAMS } from '../../shared/core/diagnostics-settings.js';
import { busmonFlags, serviceLabel, apciName, serviceInfo, serviceDetail, syncDetail, transportSeq } from '../core/busmonitor.js';
import { timestampText } from '../../shared/core/format.js';
import { ask } from '../../shared/ui/dialog.js';
import { createRunToggle } from './run-toggle.js';
import { createLineScanView } from './line-scan-view.js';
import { createDevicePage } from './device-page.js';
import { createBlinkControl } from './blink-control.js';
import { handleSecureError, isSecureAccessCode } from '../../shared/ui/secure-access-prompt.js';
import { askBackboneKey, backboneProblemText, closeBackboneKeyPrompt } from '../../shared/ui/backbone-key-prompt.js';

const POLL_MS = 1000;
const rowSeq = { n: 0 };
const SEARCH_BUDGET_MS = 1500;
const SEARCH_CHECK_EVERY = 64;
const SEARCH_ABORT = { abort: 'search' };
const VIRTUAL_MIN = 300;
const OVERSCAN = 20;
const WINDOW_MARGIN = 6;
const ROW_H = 20;
const HEAD_H = 24;
const VIEW_H = 600;
const DEFAULT_SORT = { key: 'id', dir: -1 };
const COLLATOR = new Intl.Collator('de', { numeric: true });
const PROJECT_ICON = 'home-city-outline';
const NO_PROJECT_ICON = 'file-hidden';
const DEFAULT_DPT = 'DPST-1-1';
const SERVICE_TEXT = { write: 'GroupValue_Write', read: 'GroupValue_Read', response: 'GroupValue_Response' };
const PRIO_TEXT = { system: N_('System'), normal: N_('Normal'), urgent: N_('Hoch'), low: N_('Niedrig') };
const DIR_TEXT = { in: N_('vom Bus'), out: N_('zum Bus') };
const EVENT_TEXT = { stop: { dir: N_('Stopp'), info: N_('Aufzeichnung wurde beendet') } };
const AREAS = [{ id: 'groupmonitor', icon: 'format-list-text', title: N_('Gruppenmonitor') }, { id: 'busmonitor', icon: 'lan-pending', title: N_('Busmonitor') },
  { id: 'linescan', icon: 'radar', title: N_('Linien-Scan') },
  { id: 'device', icon: 'developer-board', title: N_('Gerät') }];
const BUSMON_SERVICE = 'L_Busmon.ind';
const ROUTING_SERVICE = 'L_Data.ind';
const ACK_TEXT = { ack: 'ACK', nak: 'NAK', busy: 'BUSY' };
const OCCUPIED_TEXT = {
  group: N_('Die Schnittstelle wird gerade vom Gruppenmonitor genutzt.'),
  busmon: N_('Die Schnittstelle wird gerade vom Busmonitor genutzt.'),
  tools: N_('Die Schnittstelle wird gerade vom Linien-Scan oder einer Geräteaktion genutzt.'),
};
const ACK_TIMEOUT_TEXT = N_('Die Schnittstelle hat ein Telegramm nicht bestätigt – die Verbindung wurde beendet.');
const errorMsg = (code, detail) => (code === 'occupied' && OCCUPIED_TEXT[detail] ? t(OCCUPIED_TEXT[detail])
  : code === 'timeout' && detail === 'ack' ? t(ACK_TIMEOUT_TEXT)
    : t(statusTextKey(code, detail, ERROR_TEXT[code] ?? ERROR_TEXT.connect), { detail, address: detail }));
const ERROR_TEXT = {
  none: N_('Keine Verbindung gewählt oder gefunden – siehe Auswahl rechts in der Werkzeugleiste.'),
  bind: N_('Netzwerkkarte nicht nutzbar: {detail}'), connect: N_('Verbindung fehlgeschlagen: {detail}'),
  status: N_('Das Gerät lehnt die Verbindung ab ({detail}).'), timeout: N_('Das Gerät antwortet nicht.'), closed: N_('Die Verbindung wurde getrennt.'),
  busmonitorActive: N_('Die Schnittstelle ist im Busmonitor-Modus.'),
  busmonitorUnsupported: N_('Diese Schnittstelle unterstützt keinen Busmonitor.'),
  busmonitorBusy: N_('Der Busmonitor braucht die Schnittstelle allein – bitte andere Verbindungen zu dieser Schnittstelle schließen.'),
  addressInUse: N_('Die Absenderadresse {address} wird von einem anderen Gerät oder Programm genutzt – bitte erneut starten, der Editor nimmt dann die nächste freie.'),
  noFreeAddress: N_('Im Backbone 0.0.x ist keine freie Absenderadresse zu finden.'),
  ownAddress: N_('Die Absenderadresse im Backbone 0.0.x konnte nicht ermittelt werden.'),
  frameNotAllowed: N_('Dieser Rahmen darf nicht gesendet werden.'),
  busmonitorRouter: N_('Ein Router unterstützt keinen Busmonitor – bitte ein Interface oder Routing wählen.'),
  secureNoAccess: N_('Die Schnittstelle ist gesichert (KNX IP Secure) – für sie sind keine Zugangsdaten hinterlegt.'),
  secureNeedsTcp: N_('Der Tunnel ist gesichert (KNX IP Secure) und geht nur über TCP – Protokoll auf TCP oder Automatisch stellen.'),
  secureLogin: N_('Anmeldung an der gesicherten Schnittstelle fehlgeschlagen – Benutzer oder Passwort stimmen nicht.'),
  secureServer: N_('Die Schnittstelle weist sich nicht mit dem hinterlegten Authentifizierungscode aus – der Code oder das Gerät stimmt nicht.'),
  secureSession: N_('Die gesicherte Sitzung mit der Schnittstelle konnte nicht aufgebaut werden ({detail}).'),
  routingKeyMissing: N_('Das Routing ist gesichert (KNX IP Secure), es fehlt der Backbone Key.'),
  unsupported: N_('Dieses Gerät unterstützt das Schalten des Programmiermodus nicht.'), noReply: N_('Das Gerät antwortet nicht.'),
  refused: N_('Das Gerät hat den Programmiermodus nicht übernommen.'), verify: N_('Das Gerät hat den Programmiermodus nicht übernommen.'),
  lost: N_('Der Server wurde neu gestartet – das Blinken wurde beendet.'),
  secureNoSync: N_('Das Gerät antwortet nicht auf den gesicherten Zugriff – der Tool Key des Projekts passt nicht. Bitte das Gerät in den Werkszustand zurücksetzen oder das Projekt prüfen.'),
  secureApduTooSmall: N_('Der Weg zum Gerät erlaubt zu wenige Oktette je Telegramm; für KNX Secure sind mindestens 34 nötig.'),
  secureUnsupported: N_('Das Gerät arbeitet im sicheren Modus (KNX Secure), im Projekt ist die sichere Inbetriebnahme aber nicht aktiviert – bitte im Eigenschaften-Panel des Geräts aktivieren (mit dem Gerätezertifikat) oder das Gerät zurücksetzen.'),
};
const ENCODE_ERROR = {
  type: N_('Der Wert passt nicht zum Datentyp.'), range: N_('Der Wert liegt außerhalb des Bereichs des Datentyps.'),
  length: N_('Falsche Länge für den Datentyp.'), invalid: N_('Ungültiger Wert für den Datentyp.'),
};

const groupColumns = () => [
  { key: 'id', title: t('#'), sample: '99999' }, { key: 'time', title: t('Zeit'), sample: timeText('2026-10-22T13:45:12.345') },
  { key: 'dir', title: t('Dienst'), sample: t(DIR_TEXT.out) }, { key: 'flags', title: t('Flags') },
  { key: 'prio', title: t('Prio'), sample: t(PRIO_TEXT.low) }, { key: 'src', title: t('Quelladresse'), sample: '15.15.255' },
  { key: 'srcName', title: t('Quellname'), grow: 1, sample: 'OpenKNX: Zaehlermodul XX' },
  { key: 'dst', title: t('Zieladresse'), sample: '31/7/255' }, { key: 'dstName', title: t('Zielname'), grow: 1, sample: 'VNB Zaehler Wirkleistung L2' },
  { key: 'func', title: t('Gebäudefunktion'), grow: 0, hidden: true, minWidth: 120 }, { key: 'part', title: t('Gebäudeteil'), grow: 0, hidden: true, minWidth: 120 },
  { key: 'hops', title: t('Hop') }, { key: 'type', title: t('Typ'), sample: SERVICE_TEXT.response },
  { key: 'dpt', title: t('DPT'), sample: '14.056 Leistung (W)', grow: 1 }, { key: 'info', title: t('Info'), sample: '43 77 00 00 | 247 W', grow: 2 },
];
const busColumns = () => [
  { key: 'id', title: t('#'), sample: '99999' }, { key: 'time', title: t('Zeit'), sample: timeText('2026-10-22T13:45:12.345') },
  { key: 'dir', title: t('Dienst'), sample: BUSMON_SERVICE }, { key: 'flags', title: t('Flags'), sample: 'WFBPOLCN' },
  { key: 'prio', title: t('Prio'), sample: t(PRIO_TEXT.low) }, { key: 'src', title: t('Quelladresse'), sample: '15.15.255' },
  { key: 'srcName', title: t('Quellname'), grow: 1, sample: 'OpenKNX: Zaehlermodul XX' },
  { key: 'dst', title: t('Zieladresse'), sample: '31/7/255' }, { key: 'dstName', title: t('Zielname'), grow: 1, sample: 'VNB Zaehler Wirkleistung L2' },
  { key: 'func', title: t('Gebäudefunktion'), grow: 0, hidden: true, minWidth: 120 }, { key: 'part', title: t('Gebäudeteil'), grow: 0, hidden: true, minWidth: 120 },
  { key: 'hops', title: t('Hop') }, { key: 'type', title: t('Typ'), sample: 'PropertyValue_Response' },
  { key: 'dpt', title: t('DPT'), sample: '14.056 Leistung (W)', grow: 1 }, { key: 'info', title: t('Info'), sample: '43 77 00 00 | 247 W', grow: 2 },
  { key: 'ack', title: t('Iack'), tip: t('Bestätigung des Busses (ACK, NAK, BUSY)'), sample: 'BUSY' },
  { key: 'ts', title: t('Zeitstempel'), hidden: true, sample: '65535' }, { key: 'frame', title: t('Rahmen'), hidden: true, grow: 1, sample: 'bc 11 fc 0e 07 e1 00 80 0c' },
];

const monitorSearchColumns = () => ({
  id: 'nr', time: 'zeit', dir: 'richtung', flags: 'flags', prio: 'prio', src: ['pa', 'quelle'], srcName: 'name', dst: (r) => (r?.tg?.group ? 'ga' : 'pa'), dstName: 'name',
  func: 'funktion', part: 'teil', hops: 'hops', type: 'typ', dpt: 'dpt', info: 'wert', ack: 'ack', ts: 'ts', frame: 'rahmen',
});
const nonEmpty = (...a) => { const o = a.filter((x) => x !== '' && x !== undefined && x !== null); return o.length ? o : undefined; };
function fieldValue(key, c, tg) {
  switch (key) {
    case 'nr': return c.id;
    case 'zeit': return c.time;
    case 'richtung': return c.dir;
    case 'flags': return c.flags;
    case 'prio': return c.prio;
    case 'pa': return nonEmpty(c.src, tg.group ? '' : c.dst);
    case 'ga': return tg.group && c.dst ? c.dst : undefined;
    case 'quelle': return c.src || undefined;
    case 'name': return nonEmpty(c.srcName, c.dstName);
    case 'typ': return c.type;
    case 'dpt': return c.dpt;
    case 'wert': return c.info;
    case 'hops': return c.hops;
    case 'teil': return nonEmpty(c.srcPart, c.part);
    case 'funktion': return c.func;
    case 'ack': return c.ack;
    case 'ts': return c.ts;
    case 'rahmen': return c.frame;
    default: return undefined;
  }
}

export const timeText = (iso) => timestampText(iso, uiLang());

function destinationPlace(tg, names) {
  if (tg.group) return tg.broadcast || tg.dst === 0 ? { func: '', part: '' } : { func: names.gaFuncs?.get(tg.dst) ?? '', part: names.gaParts?.get(tg.dst) ?? '' };
  return { func: '', part: names.parts?.get(tg.dst) ?? '' };
}
export function telegramCells(tg, names, dpts = null) {
  const lang = uiLang();
  if (tg.event) {
    const ev = EVENT_TEXT[tg.event] ?? { dir: tg.event, info: '' };
    return { id: String(tg.id), time: timeText(tg.time), dir: t(ev.dir), flags: '', prio: '', src: '', srcName: '', dst: '', dstName: '', srcPart: '', func: '', part: '',
      hops: '', type: '', dpt: '', info: t(ev.info) };
  }
  const ga = tg.group ? names.gas.get(tg.dst) : null;
  const values = ga?.dpt ? valuesOf(dpts, ga.dpt) : null;
  return {
    id: String(tg.id), time: timeText(tg.time), dir: t(DIR_TEXT[tg.dir] ?? DIR_TEXT.in), flags: [tg.repeat && 'W', tg.secure && 'E'].filter(Boolean).join(''), prio: t(PRIO_TEXT[tg.prio] ?? PRIO_TEXT.low),
    src: iaText(tg.src), srcName: names.devices.get(tg.src) ?? '', dst: tg.group ? gaAddressText(tg.dst, names.style) : iaText(tg.dst), dstName: (tg.group ? ga?.name : names.devices.get(tg.dst)) ?? '',
    srcPart: names.parts?.get(tg.src) ?? '', ...destinationPlace(tg, names),
    hops: String(tg.hops ?? ''), type: withSeq(tg, secureType(tg, SERVICE_TEXT[tg.service] ?? serviceLabel(tg.tpci, tg.apci) ?? t('Sonstiges'))), dpt: dptLabel(ga?.dpt, dpts),
    info: infoOf(tg, ga?.dpt, values, lang),
  };
}
const secureOpen = (tg) => tg.secure?.status === 'ok';
const secureHidden = (tg) => !!tg.secure && !(tg.secure.status === 'ok' && tg.secure.kind === 'data');
const secureType = (tg, base) => (!tg.secure ? base : secureOpen(tg) && tg.secure.kind === 'data' && base ? `${base}(Sec)` : 'Sec');
const withSeq = (tg, text) => { const s = transportSeq(tg.tpci, tg.group); return s === null || !text ? text : `${text} (S=${s})`; };
const infoOf = (tg, dpt, values, lang) => {
  if (tg.secure && tg.secure.kind !== 'data') return syncDetail(tg.secure)?.info ?? t('(encrypted)');
  return secureHidden(tg) ? t('(encrypted)') : tg.service === 'other' ? serviceInfo(tg) ?? rawText(tg.data) : telegramInfo(tg, dpt, values, lang);
};
export function busmonCells(tg, names, dpts = null, ack = '') {
  const empty = { flags: '', prio: '', src: '', srcName: '', dst: '', dstName: '', srcPart: '', func: '', part: '', hops: '', type: '', ack: '', dpt: '', info: '', ts: '', frame: '' };
  if (tg.event) {
    const ev = EVENT_TEXT[tg.event] ?? { dir: tg.event, info: '' };
    return { ...empty, id: String(tg.id), time: timeText(tg.time), dir: t(ev.dir), info: t(ev.info) };
  }
  const lang = uiLang();
  const base = { ...empty, id: String(tg.id), time: timeText(tg.time), dir: tg.via === 'routing' ? ROUTING_SERVICE : BUSMON_SERVICE, flags: busmonFlags(tg), ts: tg.timestamp === null || tg.timestamp === undefined ? '' : String(tg.timestamp), frame: tg.frame ?? '' };
  const hexFrame = (tg.frame ?? '').toUpperCase();
  if (tg.frameKind === 'ack') return { ...base, type: ACK_TEXT[tg.ack] ?? '', info: hexFrame };
  if (tg.frameKind === 'unknown') return { ...base, type: t('Unbekannter Rahmen'), info: hexFrame };
  const ga = tg.group && !tg.broadcast ? names.gas.get(tg.dst) : null;
  const values = ga?.dpt ? valuesOf(dpts, ga.dpt) : null;
  const common = {
    ...base, src: iaText(tg.src), srcName: names.devices.get(tg.src) ?? '', dst: tg.group ? gaAddressText(tg.dst, names.style) : iaText(tg.dst),
    dstName: (tg.group ? ga?.name : names.devices.get(tg.dst)) ?? '', srcPart: names.parts?.get(tg.src) ?? '', ...destinationPlace(tg, names),
  };
  if (tg.frameKind === 'poll') return { ...common, type: 'L_Poll_Data', info: String(tg.expected ?? '') };
  const type = tg.serviceName ?? (tg.apci === null || tg.apci === undefined ? t('Sonstiges') : t('APCI {apci}', { apci: `0x${tg.apci.toString(16).padStart(3, '0')}` }));
  return {
    ...common, prio: t(PRIO_TEXT[tg.prio] ?? PRIO_TEXT.low), hops: String(tg.hops ?? ''), type: withSeq(tg, secureType(tg, type)), ack: ack ? ACK_TEXT[ack] : '', dpt: dptLabel(ga?.dpt, dpts),
    info: infoOf(tg, ga?.dpt, values, lang),
  };
}
export function busmonAcks(list) {
  const out = new Map();
  for (let i = 0; i + 1 < list.length; i++) {
    if (list[i].frameKind === 'frame' && list[i + 1].frameKind === 'ack') out.set(list[i].id, list[i + 1].ack);
  }
  return out;
}

const valuesOf = (dpts, id) => (dpts ?? []).find((d) => d.id === id)?.values ?? null;

export function dptChoices(projectDpts = null) {
  const text = new Map((projectDpts ?? []).map((d) => [d.id, d.text && d.text !== d.number ? d.text : '']));
  const out = [];
  let main = null;
  for (const d of specDpts()) {
    const m = d.number.split('.')[0];
    if (m !== main) {
      main = m;
      const info = dptInfo(`DPT-${m}`);
      out.push({ id: `DPT-${m}`, label: `${m}.* ${text.get(`DPT-${m}`) || koSizeOf(info?.bits) || ''}`.trim() });
    }
    out.push({ id: d.id, label: `${d.number} ${text.get(d.id) || d.text}` });
  }
  return out;
}

export function writeData(dpt, input) {
  if (!input || input.error) return { error: input?.error ?? t('Bitte einen Wert eingeben.') };
  const bits = dptInfo(dpt)?.bits ?? null;
  if (input.hex) {
    const bytes = input.hex;
    const small = bits !== null ? bits <= 6 : bytes.length === 1 && bytes[0] <= 0x3f;
    if (small && (bytes.length !== 1 || bytes[0] > 0x3f)) return { error: t(ENCODE_ERROR.range) };
    return { data: bytes, small };
  }
  const r = encodeDpt(dpt, input.value);
  if (!r) return { error: t('Für diesen Datentyp gibt es noch keine Umwandlung – bitte „Hexadecimal“ nutzen.') };
  if (r.error) return { error: t(ENCODE_ERROR[r.error] ?? ENCODE_ERROR.invalid) };
  return { data: [...r.bytes], small: r.bits <= 6 };
}

export function createDiagnosticsView(ctx) {
  const st = {
    host: null, table: null, timer: null, polling: false, inflight: null, pollAgain: false, gen: 0, telegrams: createRing(DEFAULT_MAX_TELEGRAMS), lastId: 0, status: null, error: '', errSeen: undefined, toggle: null, sel: null, marks: null, anchor: null, filter: '', compiled: null, costly: null, costlyShown: false,
    project: undefined, projectChosen: false, names: monitorNames(null), projectDpts: null, area: 'groupmonitor',
    busy: false, search: null, prjTools: null, prjMenu: null, sendRows: null, sendFocus: null, recv: new Map(), gaLen: null,
    frame: null, saved: {}, namesVer: 0, rows: null, win: null, match: null, filtering: false, hits: null, shown: 0, rowH: null, headH: null, scrollFrame: 0, filterTimer: null, order: createLiveOrder(),
  };
  const exportMenu = createToolMenu();
  const directMenu = createToolMenu();
  const isBus = () => st.area === 'busmonitor';
  const isScan = () => st.area === 'linescan' || st.area === 'device';
  const alertBox = (text) => ask(text, { title: t('Gerät'), icon: 'alert-circle-outline', buttons: [{ label: t('OK'), value: true, primary: true }] });
  const stateText = (v) => (v === true ? t('an') : v === false ? t('aus') : '');
  const blink = createBlinkControl({
    api: () => ctx.config.api.diagnostics.device,
    shown: () => !!st.host?.isConnected && !st.host.hidden,
    onError: (e) => alertBox(e?.message ?? String(e)),
    onFinish: (job) => {
      if (job.restored === false) {
        alertBox(t('Der Programmiermodus von {address} konnte nicht wiederhergestellt werden – bitte am Gerät prüfen (vorher: {state}).', { address: job.address, state: stateText(job.original) })
          + (job.error ? `\n${errorMsg(job.error.code, job.error.detail)}` : ''));
      } else if (job.error) {
        handleSecureError({ api: ctx.config.api, unlockProject: ctx.unlockProjectFor, code: job.error.code }).then((handled) => { if (!handled) alertBox(errorMsg(job.error.code, job.error.detail)); });
      }
    },
  });
  const lastValues = createLastValues({ api: ctx.config.api, lang: uiLang });
  const pageLife = new AbortController();
  window.addEventListener('pagehide', () => { blink.leave(); }, { signal: pageLife.signal });
  const scanDeps = {
    names: () => st.names, project: () => st.project ?? '',
    groupStatus: async () => {
      const s = await ctx.config.api.diagnostics.state?.().catch(() => null);
      if (s?.tools) return { target: s.tools.target ?? null };
      return ctx.config.api.diagnostics.monitor.status(Number.MAX_SAFE_INTEGER);
    },
    errorText: (code, detail) => errorMsg(code, detail),
    openDevice: (address) => openDevice(address),
    reloadProject: () => { if (st.project && !st.reloading) { st.reloading = true; useProject(st.project, { keep: true }).finally(() => { st.reloading = false; }); } },
  };
  const catalogs = async () => {
    const prj = st.project;
    if (!prj) return null;
    const [project, global] = await Promise.all([ctx.config.api.projects.catalog.list(prj), ctx.config.api.catalog.list().catch(() => [])]);
    return { project, global };
  };
  const projectChanged = async () => { const prj = st.project; if (prj) { await useProject(prj, { keep: true }); await ctx.reloadProject?.(prj); } };
  const scan = createLineScanView(ctx, { ...scanDeps, catalogs, projectChanged });
  const page = createDevicePage(ctx, { names: () => st.names, project: () => st.project ?? '', blink, errorText: scanDeps.errorText, groupStatus: scanDeps.groupStatus, catalogs, projectChanged });
  const scanView = () => (st.area === 'device' ? page : scan);
  const api = () => (isBus() ? ctx.config.api.diagnostics.busmonitor : ctx.config.api.diagnostics.monitor);
  const MODE_KEYS = ['telegrams', 'lastId', 'status', 'sel', 'marks', 'anchor', 'error'];
  function switchArea(id) {
    if (id === st.area) return;
    blink.leave();
    st.saved[st.area] = Object.fromEntries(MODE_KEYS.map((k) => [k, st[k]]));
    st.selection?.destroy();
    st.selection = null;
    st.area = id;
    Object.assign(st, st.saved[id] ?? { telegrams: createRing(st.telegrams.capacity), lastId: 0, status: null, sel: null, marks: null, anchor: null, error: '' });
    st.rows = null;
    st.match = null;
    st.search?.update({ fields: fieldsNow() });
    st.shown = 0;
    clearTimeout(st.timer);
    st.timer = null;
    st.errSeen = undefined;
    st.polling = false;
    if (isScan()) clearBackboneStatus();
  }
  const searchStyle = () => st.search?.update({ gaStyle: st.names.style });
  const shown = () => !!st.host?.isConnected && !st.host.hidden;
  const projects = () => ctx.monitorProjects?.() ?? [];
  const q = (sel) => st.host?.querySelector(sel);

  function resecure() {
    const stale = (ring) => ring?.count?.((x) => x.secure) > 0;
    if (stale(st.telegrams)) { st.telegrams.clear(); st.lastId = 0; st.gen++; clearTimeout(st.timer); st.timer = null; if (shown()) poll(); }
    for (const saved of Object.values(st.saved ?? {})) if (stale(saved.telegrams)) { saved.telegrams.clear(); saved.lastId = 0; }
  }
  async function useProject(id, { keep = false } = {}) {
    const prj = id || '';
    lastValues.report(prj)?.then(resecure);
    const req = (st.projectReq = (st.projectReq ?? 0) + 1);
    st.project = prj;
    if (!keep) {
      st.names = monitorNames(null);
      st.projectDpts = null;
      st.gaLen = null;
      st.namesVer++;
      searchStyle();
      for (const r of st.sendRows ?? []) r.gaPick?.close();
      renderDptSelect();
      refreshView(true);
      ctx.renderProps?.();
    }
    if (prj) {
      const load = async () => {
        const project = await ctx.config.api.projects.get(prj);
        let dpts = null;
        try { dpts = await ctx.config.api.projects.dpts(prj); } catch { dpts = null; }
        if (st.projectReq !== req) return;
        st.names = monitorNames(project, t);
        st.projectDpts = dpts;
        st.namesVer++;
        searchStyle();
        loadGaLengths(prj, req);
      };
      try { await load(); } catch (e) {
        let err = e;
        if (isLocked(e) && await ctx.unlockProjectFor?.(prj, e.data)) {
          try { await load(); err = null; } catch (e2) { err = e2; }
        }
        if (err && st.projectReq === req) {
          st.names = monitorNames(null);
          st.projectDpts = null;
          st.namesVer++;
          searchStyle();
          ctx.setStatus?.(isLocked(err) ? t('Projekt nicht geöffnet – ohne Projektpasswort zeigt der Gruppenmonitor nur Rohdaten.')
            : t('Projekt nicht lesbar – Rohdaten: {detail}', { detail: err?.message ?? String(err) }), true);
        }
      }
    }
    if (st.projectReq !== req) return;
    for (const r of st.sendRows ?? []) { r.gaPick?.close(); followGa(r); }
    renderDptSelect();
    refreshView(!keep);
    ctx.renderProps?.();
  }
  function loadGaLengths(prj, req) {
    Promise.resolve().then(() => ctx.config.api.projects.groupAddresses?.lengths?.(prj)).then((res) => res ?? null, () => null).then((lengths) => {
      if (st.projectReq !== req) return;
      st.gaLen = lengths;
      renderDptSelect();
    });
  }
  function refreshView(rebuild) {
    if (isScan() && rebuild && st.host?.isConnected) render(st.host, { refresh: false });
    else if (isScan()) { scanView().syncLines?.(); redraw(); }
    else redraw();
  }
  function neighbourProject(list) {
    const prev = st.openIds ?? [];
    const i = prev.indexOf(st.project);
    const open = (id) => list.some((p) => p.id === id);
    if (i >= 0) {
      const next = prev.slice(i + 1).find(open) ?? prev.slice(0, i).reverse().find(open);
      if (next) return next;
    }
    return (list.find((p) => p.id === ctx.activeProjectId?.()) ?? list[0])?.id ?? '';
  }
  function defaultProject() {
    const list = projects();
    const wasEmpty = !(st.openIds ?? []).length;
    if (st.project !== undefined && (st.project === '' ? !list.length || (st.projectChosen && !wasEmpty) : list.some((p) => p.id === st.project))) return null;
    return st.project ? neighbourProject(list) : (list.find((p) => p.id === ctx.activeProjectId?.()) ?? list[0])?.id ?? '';
  }

  const statusOf = (r) => ({ running: !!r.running, connected: !!r.connected, waiting: !!r.waiting, connection: r.connection ?? null, target: r.target ?? null, error: r.error ?? null, received: r.received ?? null, dropped: r.dropped ?? 0,
    startedAt: r.startedAt ?? null, stoppedAt: r.stoppedAt ?? null, host: r.host ?? '', link: r.link ?? null });
  function poll() {
    clearTimeout(st.timer);
    st.timer = null;
    if (st.inflight) { st.pollAgain = true; return st.inflight; }
    st.inflight = (async () => {
      try {
        do { st.pollAgain = false; await pollOnce(); } while (st.pollAgain && shown() && !isScan());
      } finally { st.inflight = null; }
    })();
    return st.inflight;
  }
  async function pollOnce() {
    clearTimeout(st.timer);
    st.timer = null;
    if (!shown() || isScan()) { st.polling = false; return; }
    st.polling = true;
    const area = st.area;
    const gen = st.gen;
    try {
      const r = await api().status(st.lastId);
      if (st.area !== area) return;
      if (st.gen !== gen) { st.pollAgain = true; return; }
      const reset = r.lastId < st.lastId;
      const fresh = (r.telegrams ?? []).filter((x) => reset || x.id > st.lastId);
      const last = r.telegrams?.length ? r.telegrams[r.telegrams.length - 1].id : null;
      const status = statusOf(r);
      const changed = fresh.length || JSON.stringify(status) !== JSON.stringify(st.status) || reset;
      if (reset) { st.telegrams.clear(); if (!isBus()) st.recv.clear(); }
      if (Number.isInteger(r.capacity) && r.capacity !== st.telegrams.capacity) st.telegrams.resize(r.capacity);
      st.status = status;
      noteStatus(status.error);
      st.lastId = r.more && last !== null ? last : r.lastId;
      for (const x of fresh) { st.telegrams.push(x); if (!isBus()) noteRecv(x); }
      if (!isBus() && !status.running) st.recv.clear();
      if (changed) redraw('live');
      if (r.more) { if (shown()) st.timer = setTimeout(poll, 0); else st.polling = false; return; }
    } catch (e) { if (st.area !== area) return; noteError(e?.message ?? String(e)); }
    if (shown()) st.timer = setTimeout(poll, POLL_MS); else st.polling = false;
  }

  const errorOf = (e) => (e ? errorMsg(e.code, e.detail) : '');
  const failNow = (text) => ask(text, { title: t('Diagnose'), icon: 'alert-circle-outline', buttons: [{ label: t('OK'), value: true, primary: true }] });
  function noteError(text) {
    const first = st.errSeen === undefined;
    const changed = text !== (st.errSeen ?? '');
    st.errSeen = text;
    if (text && changed && !first) failNow(text);
  }

  function noteStatus(e) {
    if (!(e && isSecureAccessCode(e.code))) { noteError(errorOf(e)); return; }
    const first = st.errSeen === undefined;
    const text = errorOf(e);
    const changed = text !== (st.errSeen ?? '');
    st.errSeen = text;
    if (!changed || first) return;
    handleSecureError({ api: ctx.config.api, unlockProject: ctx.unlockProjectFor, code: e.code, retry: async () => { st.errSeen = ''; await start(); } }).then((handled) => { if (!handled) failNow(text); });
  }

  const backbone = { id: null, open: false, declined: null, text: '' };
  const statusEl = () => document.getElementById('status');
  function clearBackboneStatus() {
    const el = statusEl();
    if (backbone.text && (!el || el.textContent === backbone.text)) ctx.setStatus?.('');
    backbone.text = '';
  }
  function offerBackboneKey(s) {
    const missing = s?.routingKeyMissing ?? null;
    const unconfirmed = s?.routingKeyUnconfirmed ?? null;
    const text = unconfirmed ? backboneProblemText()
      : missing ? t('Gesichertes Routing ohne Backbone Key – der Monitor sieht nur verschlüsselte Rahmen.')
        : s?.routingKeyRememberFailed ? t('Der Backbone Key konnte nicht im Schlüsselbund gemerkt werden.') : '';
    if (!text) { backbone.id = backbone.declined = null; clearBackboneStatus(); return; }
    if (text !== backbone.text) { backbone.text = text; ctx.setStatus?.(text); }
    const id = unconfirmed ? `u:${unconfirmed.card}` : missing ? `m:${missing.card}:${missing.reason ?? ''}` : null;
    if (id !== backbone.id) { backbone.id = id; backbone.declined = null; }
    if (!id || backbone.open || backbone.declined === id || !ctx.config.api.diagnostics.routingSecureSession) return;
    backbone.open = true;
    askBackboneKey({ api: ctx.config.api, missing, unconfirmed, unlockProject: ctx.unlockProjectFor }).then((outcome) => {
      backbone.open = false;
      if (outcome === 'cancelled') backbone.declined = id;
      else if (outcome === 'saved') clearBackboneStatus();
    });
  }

  async function act(fn) {
    const area = st.area;
    try { const s = await fn(); if (s && st.area === area) { st.status = statusOf(s); noteStatus(st.status.error); } } catch (e) {
      if (st.area === area) failNow(e?.data?.code === 'occupied' || e?.code === 'occupied' ? errorMsg('occupied', e.data?.detail ?? e.detail) : (e?.message ?? String(e)));
    }
    if (st.area === area) redraw();
  }
  const start = () => act(() => api().start());
  const stop = () => act(() => api().stop());
  const clear = () => act(async () => { const s = await api().clear(); st.telegrams.clear(); if (!isBus()) st.recv.clear(); st.match = null; resetSelection(); ctx.renderProps?.(); return s; });

  function refuse(text) { ctx.setStatus?.(text, 'hint'); }
  function fail(e) { const text = e?.message ?? String(e); ctx.setStatus?.(text, e instanceof Error ? e : true); }
  function gaOf(text) {
    const v = String(text ?? '').trim();
    const style = st.project ? st.names.style : 'ThreeLevel';
    const ok = style === 'TwoLevel' ? /^\d+\/\d+$/.test(v) : style === 'Free' ? /^\d+$/.test(v) : /^\d+\/\d+\/\d+$/.test(v);
    return ok ? parseGroupAddress(v) : null;
  }
  const refuseGa = () => refuse(t('Bitte eine gültige Gruppenadresse eingeben (z. B. 1/2/3).'));
  const sendTarget = () => (st.sendFocus && ensureSendRows().includes(st.sendFocus) ? st.sendFocus : ensureSendRows()[0]);
  async function send(service, r = sendTarget()) {
    const ga = gaOf(r.ga);
    if (!ga) return refuseGa();
    let body = { ga, service, ...(st.project && { project: st.project }) };
    if (service === 'write') {
      const w = writeData(r.dpt, r.dptInput?.read());
      if (w.error) return refuse(w.error);
      body = { ...body, data: w.data, small: w.small };
    }
    return transmit(body, ga);
  }
  async function transmit(body, ga) {
    st.busy = true;
    redrawSend();
    try {
      await api().send(body);
      rememberGa(st.project, ga);
    } catch (e) { fail(e); }
    st.busy = false;
    redrawSend();
    poll();
    return undefined;
  }
  async function sendDirect(r, e) {
    const ga = gaOf(r.ga);
    if (!ga) return refuseGa();
    const w = Number.isInteger(e.raw) ? { data: [e.raw], small: true } : quickData(r.dpt, e);
    if (w.error) return refuse(w.error);
    return transmit({ ga, service: 'write', data: w.data, small: w.small, ...(st.project && { project: st.project }) }, ga);
  }

  async function dimSend(raw, ga) {
    try {
      await api().send({ ga, service: 'write', data: [raw], small: true, ...(st.project && { project: st.project }) });
      rememberGa(st.project, ga);
      return true;
    } catch (e) { fail(e); return false; } finally { poll(); }
  }
  function dimPress(raw, r) {
    const ga = gaOf(r.ga);
    if (!ga) { refuseGa(); return false; }
    r.dimGa = ga;
    return dimSend(raw, ga);
  }

  async function readValues(prj, gas) {
    const monitor = ctx.config.api.diagnostics.monitor;
    const req = st.projectReq ?? 0;
    const conn = await connectMonitor(() => readValues(prj, gas));
    if (conn !== true) return conn.again;
    let sent = 0;
    for (const ga of gas) {
      if ((st.projectReq ?? 0) !== req) break;
      try { await monitor.send({ ga, service: 'read', readFor: prj, project: prj }); sent++; } catch (e) { failMonitor(e); break; }
    }
    return sent;
  }

  function systemClockNow(now = new Date()) {
    const y = now.getFullYear();
    const standard = Math.max(new Date(y, 0, 1).getTimezoneOffset(), new Date(y, 6, 1).getTimezoneOffset());
    const dayOfWeek = weekdayOf(y, now.getMonth() + 1, now.getDate());
    return { year: y, month: now.getMonth() + 1, day: now.getDate(), dayOfWeek, hour: now.getHours(), minute: now.getMinutes(), second: now.getSeconds(),
      flags: { fault: false, noYear: false, noDate: false, noDayOfWeek: false, noTime: false, summerTime: now.getTimezoneOffset() < standard, noWorkingDay: false, workingDay: dayOfWeek <= 5, clockQuality: false } };
  }
  function quickData(dptId, quick) {
    const dpt = normalizeDpt(dptId);
    let input = { value: quick.value };
    if (quick.now && normalizeDpt(dpt, 'number')?.startsWith('19.')) input = { value: systemClockNow() };
    else if (quick.now) {
      const probe = createDptInput({ dpt });
      const day = probe.element.querySelector('.dpt-day');
      if (day) { const n = new Date(); day.value = String(weekdayOf(n.getFullYear(), n.getMonth() + 1, n.getDate())); }
      input = probe.read();
      probe.destroy();
    }
    return writeData(dpt, input);
  }
  async function writeValues(prj, gas, opts = {}) {
    let w;
    if (Number.isInteger(opts.raw) && opts.raw >= 0 && opts.raw <= 0x3f) w = { data: [opts.raw], small: true };
    else if (opts.quick) {
      w = quickData(opts.dpt, opts.quick);
      if (w.error) { refuse(w.error); return 0; }
    }
    else {
      const dpts = opts.dpts ?? await projectDptsOf(prj);
      const values = (id) => (dpts ?? []).find((d) => d.id === id)?.values ?? null;
      const dpt = opts.dpt ? normalizeDpt(opts.dpt) : null;
      await openWriteValueDialog(document.body, { label: opts.label ?? '', dpt, choices: dptChoices(dpts), values, convert: writeData, refuse, send: (v) => sendWrites(prj, gas, v, !!v.hold) }).result;
      return 0;
    }
    return sendWrites(prj, gas, w, !!opts.hold);
  }
  async function projectDptsOf(prj) {
    if (prj === st.project && st.projectDpts) return st.projectDpts;
    try { return await ctx.config.api.projects.dpts(prj); } catch { return null; }
  }
  async function sendWrites(prj, gas, w, hold = false) {
    const monitor = ctx.config.api.diagnostics.monitor;
    const conn = await connectMonitor(() => sendWrites(prj, gas, w, hold), { hold });
    if (conn !== true) return conn.again;
    let sent = 0;
    for (const ga of gas) {
      try { await monitor.send({ ga, service: 'write', data: w.data, small: w.small, project: prj, writeFor: prj }); sent++; } catch (e) { failMonitor(e); break; }
    }
    return sent;
  }

  const failMonitor = (e) => failNow(e?.data?.code === 'occupied' || e?.code === 'occupied' ? errorMsg('occupied', e.data?.detail ?? e.detail) : (e?.message ?? String(e)));
  async function connectMonitor(retry, { hold = false } = {}) {
    const monitor = ctx.config.api.diagnostics.monitor;
    try {
      const state = () => monitor.status(Number.MAX_SAFE_INTEGER);
      let s = await state();
      const started = !s?.running;
      if (started) s = await monitor.start();
      for (let i = 0; i < 10 && s?.running && !s.connected && !s.error; i++) { await new Promise((r) => setTimeout(r, 300)); s = await state(); }
      if (!s?.running || !s.connected) {
        const text = s?.error ? errorMsg(s.error.code, s.error.detail) : errorMsg('connect', '');
        if (!isBus()) st.errSeen = text;
        if (s?.error && isSecureAccessCode(s.error.code)) {
          let again = 0;
          const handled = await handleSecureError({ api: ctx.config.api, unlockProject: ctx.unlockProjectFor, code: s.error.code, ...(!hold && { retry: async () => { if (!isBus()) st.errSeen = ''; again = (await retry()) || 0; } }) });
          if (handled) {
            if (hold && !isBus()) st.errSeen = '';
            if (hold) ctx.setStatus?.(t('Zugang gespeichert – bitte die Taste erneut drücken.'), 'hint');
            return { again };
          }
        }
        failNow(text);
        if (!isBus() && st.host?.isConnected && !st.polling) poll();
        return { again: 0 };
      }
      if (started && !isBus() && !st.polling) poll();
    } catch (e) { failMonitor(e); return { again: 0 }; }
    return true;
  }

  function gaEntry(r) {
    const n = gaOf(r.ga);
    return n === null ? undefined : st.names.gas.get(n);
  }
  function takeGa(text, r = sendTarget()) {
    r.ga = text;
    r.gaInput?.setValue(text);
    const g = gaEntry(r);
    r.gaKey = g?.id ?? '';
    if (g?.dpt) r.dpt = normalizeDpt(g.dpt) ?? DEFAULT_DPT;
    renderDptSelect(r);
    redrawSend();
  }
  function onGaInput(r, value) {
    r.ga = value;
    if (followGa(r)) renderDptSelect(r);
    redrawSend();
  }
  function followGa(r) {
    const g = gaEntry(r);
    if ((g?.id ?? '') === r.gaKey) return false;
    r.gaKey = g?.id ?? '';
    if (g?.dpt) r.dpt = normalizeDpt(g.dpt) ?? DEFAULT_DPT;
    return true;
  }

  const indexOfId = (id) => st.telegrams.indexWhere((x) => x.id >= id);
  const ackAt = (i) => {
    const a = st.telegrams.at(i);
    const b = a?.frameKind === 'frame' ? st.telegrams.at(i + 1) : null;
    return b?.frameKind === 'ack' ? b.ack : '';
  };
  const cellsAt = (i) => (isBus() ? busmonCells(st.telegrams.at(i), st.names, st.projectDpts, ackAt(i)) : telegramCells(st.telegrams.at(i), st.names, st.projectDpts));
  const columnsNow = () => (isBus() ? busColumns() : groupColumns());
  const storeKey = () => (isBus() ? 'openknx.cols.diagbusmon' : 'openknx.cols.diagmonitor');
  const sortNow = () => columnState(storeKey(), columnsNow(), DEFAULT_SORT).sort;
  const fieldsNow = () => (isBus() ? BUS_FIELDS : GROUP_FIELDS);
  const normText = () => st.filter.trim().replace(/\s+/g, ' ');
  function queryNow() {
    const text = normText();
    const style = st.names.style;
    const c = st.compiled;
    if (c && c.text === text && c.area === st.area && c.style === style) return c;
    return (st.compiled = { text, area: st.area, style, query: compileQuery(st.filter, fieldsNow(), { gaStyle: style }) });
  }
  let curCells = null;
  let curTg = null;
  const getField = (key) => fieldValue(key, curCells, curTg);
  let memoIdx = -1;
  let memoCells = null;
  const cellsOnce = (i) => { if (memoIdx !== i) { memoCells = cellsAt(i); memoIdx = i; } return memoCells; };
  let deadline = Infinity;
  let evals = 0;
  const startBudget = () => { deadline = performance.now() + (ctx.searchBudgetMs ?? SEARCH_BUDGET_MS); evals = 0; memoIdx = -1; };
  const matches = (i, query) => {
    if ((++evals % SEARCH_CHECK_EVERY) === 0 && performance.now() > deadline) throw SEARCH_ABORT;
    curTg = st.telegrams.at(i);
    curCells = cellsOnce(i);
    return query.match(getField);
  };

  function matchList(query, text) {
    const ring = st.telegrams;
    const first = ring.at(0).id;
    const last = ring.at(ring.length - 1).id;
    const base = `${st.area}|${st.namesVer}`;
    let m = st.match;
    if (m && (m.ring !== ring || m.base !== base || m.done > last)) m = null;
    if (m && m.text !== text) {
      if (!query.refines(m.query)) m = null;
      else {
        const keep = [];
        for (let k = m.head; k < m.ids.length; k++) if (m.ids[k] >= first && matches(m.ids[k] - first, query)) keep.push(m.ids[k]);
        m = { ...m, text, query, ids: keep, head: 0 };
      }
    }
    if (!m) m = { ring, base, text, query, ids: [], head: 0, done: first - 1 };
    while (m.head < m.ids.length && m.ids[m.head] < first) m.head++;
    if (m.head > 4096 && m.head * 2 > m.ids.length) { m.ids = m.ids.slice(m.head); m.head = 0; }
    const from = Math.max(first, m.done);
    if (m.ids.length > m.head && m.ids[m.ids.length - 1] === from) m.ids.pop();
    for (let id = from; id <= last; id++) if (matches(id - first, query)) m.ids.push(id);
    m.done = last;
    st.match = m;
    return m;
  }

  function rowIndex() {
    const ring = st.telegrams;
    memoIdx = -1;
    const { text, query } = queryNow();
    const key = `${st.area}|${text}|${query.sig}`;
    if (st.costly && st.costly !== key) st.costly = null;
    const costly = st.costly === key;
    if (costly !== st.costlyShown) { st.costlyShown = costly; st.search?.setError(costly ? t('Suche zu aufwendig – bitte den Ausdruck vereinfachen') : null); }
    const f = !query.empty && !costly;
    st.filtering = f;
    const sort = sortNow();
    let n = ring.length;
    if (!f) st.match = null;
    if (!sort || sort.key === 'id') st.order = createLiveOrder();
    if (!n) return { n: 0, at: () => 0 };
    const first = ring.at(0).id;
    if (f && query.terms.some((x) => x.kind === 'regex' && x.re)) startBudget(); else deadline = Infinity;
    try {
      if (sort && sort.key !== 'id') {
        const o = st.order.update({
          sig: `${st.area}|${st.namesVer}|${text}|${query.sig}|${f}|${sort.key}|${sort.dir}`, first, last: ring.at(n - 1).id, dir: sort.dir, cmp: (a, b) => COLLATOR.compare(a, b),
          accept: f ? (id) => matches(id - first, query) : () => true, recheckLast: isBus(),
          keyOf: (id) => String(cellsOnce(id - first)[sort.key] ?? '').toLocaleLowerCase(locale()),
        });
        return { n: o.n, at: (i) => o.id(i) - first };
      }
      let at = (i) => i;
      if (f) {
        const m = matchList(query, text);
        n = m.ids.length - m.head;
        at = (i) => m.ids[m.head + i] - first;
      }
      if (sort?.key === 'id' && sort.dir < 0) { const base = at; return { n, at: (i) => base(n - 1 - i) }; }
      return { n, at };
    } catch (e) {
      if (e !== SEARCH_ABORT) throw e;
      st.costly = key;
      st.match = null;
      st.order = createLiveOrder();
      return rowIndex();
    }
  }

  const idAt = (rows, i) => st.telegrams.at(rows.at(i)).id;
  function newerRows(rows, id) {
    let lo = 0, hi = rows.n;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (idAt(rows, mid) > id) lo = mid + 1; else hi = mid; }
    return lo;
  }

  function windowOf(n, scrollTop, viewH, rowH) {
    if (n <= VIRTUAL_MIN) return { top: 0, count: n };
    let top = Math.max(0, Math.floor(scrollTop / rowH) - OVERSCAN);
    if (top > 0 && top % 2 === 0) top -= 1;
    const count = Math.min(n - top, Math.ceil(viewH / rowH) + 2 * OVERSCAN);
    return { top, count };
  }
  function bodyItems(rows, win, rowH) {
    const items = [];
    if (win.top > 0) items.push({ spacer: win.top * rowH });
    for (let i = win.top; i < win.top + win.count; i++) { const ix = rows.at(i); items.push({ tg: st.telegrams.at(ix), cells: cellsAt(ix) }); }
    const rest = rows.n - win.top - win.count;
    if (rest > 0) items.push({ spacer: rest * rowH });
    return items;
  }

  function redrawBar() {
    if (!st.host?.isConnected) return;
    const running = !!st.status?.running;
    const noConnection = !!st.status && !st.status.target;
    st.toggle.update({ running, disabled: noConnection, title: noConnection ? t(ERROR_TEXT.none) : '' });
    q('[data-action="clear"]').disabled = !st.telegrams.length;
    const exp = q('[data-action="export"]');
    if (exp) exp.disabled = !st.telegrams.length;
    redrawCount();
  }

  function redrawCount() {
    const out = q('.diag-count');
    if (!out) return;
    const buffer = st.telegrams.length;
    const n = Math.max(st.status?.received ?? buffer, buffer);
    const hits = buffer && st.hits != null ? st.hits : null;
    const over = n > buffer;
    if (hits != null) {
      const shown = hits, filtered = buffer - hits;
      out.textContent = over
        ? t('Nachrichtenzähler: {n} ({buffer} im Puffer, {shown} angezeigt, {filtered} gefiltert)', { n, buffer, shown, filtered })
        : t('Nachrichtenzähler: {n} ({shown} angezeigt, {filtered} gefiltert)', { n, shown, filtered });
    } else {
      out.textContent = over ? t('Nachrichtenzähler: {n} ({buffer} im Puffer)', { n, buffer }) : t('Nachrichtenzähler: {n}', { n });
    }
  }

  function recvText(r) {
    if (!st.status?.running) return '';
    const n = gaOf(r.ga);
    const tg = n === null ? null : st.recv.get(n);
    return tg ? telegramValue(tg, r.dpt, dptValues(r.dpt), uiLang()).text : '';
  }
  function noteRecv(x) {
    if (x.group && !x.broadcast && (x.service === 'write' || x.service === 'response') && !secureHidden(x)) st.recv.set(x.dst, x);
  }
  const sendOff = (r) => st.busy || !st.status?.connected || gaOf(r.ga) === null;
  function redrawSend() {
    if (!st.host?.isConnected || !q('.diag-sendlist')) return;
    const listed = gaListItems().length;
    for (const r of st.sendRows ?? []) {
      syncGaStyle(r);
      r.gaInput?.setDropDisabled(!listed);
      const off = sendOff(r);
      r.write.disabled = off;
      r.read.disabled = off;
      r.drop.disabled = off;
      for (const b of r.bits.querySelectorAll('button')) b.disabled = off;
      for (const b of r.dim?.keys.querySelectorAll('button') ?? []) b.disabled = !st.status?.connected;
      const text = recvText(r);
      if (r.recv.value !== text) r.recv.value = text;
    }
  }

  function redrawTable(mode = 'rebuild') {
    const box = q('.diag-telegrams');
    if (!box) return;
    if (document.querySelector('.col-menu')) {
      if (!st.redrawLater) {
        st.redrawLater = true;
        const wait = () => { if (document.querySelector('.col-menu')) requestAnimationFrame(wait); else { st.redrawLater = false; redrawTable(); } };
        requestAnimationFrame(wait);
      }
      return;
    }
    if (mode === 'scroll' && !st.rows) mode = 'live';
    if (mode !== 'scroll') st.rows = rowIndex();
    const rows = st.rows;
    const n = rows.n;
    if (mode !== 'scroll') { st.hits = st.filtering ? n : null; redrawCount(); }
    const rowH = st.rowH ?? ROW_H;
    const headH = st.headH ?? HEAD_H;
    const viewH = box.clientHeight || VIEW_H;
    const sortK = sortNow();
    const newestTop = sortK?.key === 'id' && sortK.dir < 0;
    const atEnd = !newestTop && box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    const { scrollLeft } = box;
    let scrollTop = box.scrollTop;
    if (newestTop && mode === 'live' && st.topId != null && scrollTop > 4) scrollTop += newerRows(rows, st.topId) * rowH;
    else if (newestTop && mode !== 'scroll' && scrollTop <= 4) scrollTop = 0;
    if (mode !== 'scroll') st.topId = n ? idAt(rows, 0) : null;
    const win = windowOf(n, atEnd ? Math.max(0, headH + n * rowH - viewH) : scrollTop, viewH, rowH);
    const items = bodyItems(rows, win, rowH);
    st.win = win;
    if (mode !== 'rebuild' && n > 0 && st.shown > 0 && st.table && box.contains(st.table.table)) {
      st.table.setItems(items);
    } else {
      st.table?.destroy();
      st.table = null;
      box.replaceChildren();
      st.table = createColumnTable(box, {
        storeKey: storeKey(), cls: 'data-table project-devices-table diag-table', columns: columnsNow(), items, lead: true, fitCells: true, presorted: true,
        search: st.filtering ? { query: queryNow().query, fields: monitorSearchColumns() } : null,
        value: () => '',
        defaultSort: DEFAULT_SORT, onChange: () => redrawTable(),
        row: (r) => {
          const bad = isBus() && (r.tg.ack === 'nak' || r.tg.ack === 'busy' || r.tg.fcsOk === false || r.tg.lengthOk === false || Object.values(r.tg.status ?? {}).some((v) => v === true));
          const tr = el('tr', `${isMarked(r.tg.id) ? 'selected ' : ''}diag-${r.tg.dir}${bad ? ' diag-bad' : ''}${r.tg.secure ? ' diag-secure' : ''}`.trim(), { 'data-telegram': String(r.tg.id) });
          const lead = r.tg.event ? el('span', '', { 'aria-hidden': 'true' }) : el('span', `mdi mdi-${r.tg.dir === 'out' ? 'arrow-left-bold-outline' : 'arrow-right-bold-outline'}`, { 'aria-hidden': 'true' });
          return { tr, cells: r.cells, lead };
        },
      });
      if (!n) {
        box.append(el('p', 'diag-empty', { text: st.telegrams.length ? t('Kein Telegramm passt zur Suche.') : isBus() ? (st.status?.running ? t('Noch keine Rahmen empfangen.') : t('Der Busmonitor ist angehalten – „Start“ verbindet über die gewählte Verbindung.'))
          : st.status?.running ? t('Noch keine Telegramme empfangen.')
            : t('Mitlesen ist angehalten – „Start“ verbindet über die gewählte Verbindung.') }));
      }
    }
    st.shown = n;
    st.selection?.sync();
    if (mode !== 'scroll' || atEnd) {
      box.scrollLeft = scrollLeft;
      box.scrollTop = atEnd ? box.scrollHeight : scrollTop;
    }
    if (mode !== 'scroll') {
      const rowRect = box.querySelector('tbody tr[data-telegram]')?.getBoundingClientRect().height;
      const headRect = box.querySelector('thead')?.getBoundingClientRect().height;
      if (rowRect > 0 && headRect > 0 && (rowRect !== st.rowH || headRect !== st.headH)) {
        st.rowH = rowRect;
        st.headH = headRect;
        if (n > VIRTUAL_MIN) redrawTable('scroll');
      }
    }
  }

  function rowOfId(id) {
    if (id === null || id === undefined || !st.rows) return -1;
    const ix = indexOfId(id);
    if (ix < 0 || st.telegrams.at(ix)?.id !== id) return -1;
    for (let i = 0; i < st.rows.n; i++) if (st.rows.at(i) === ix) return i;
    return -1;
  }
  const selectedRow = () => rowOfId(st.sel);

  const isMarked = (id) => (st.marks ? st.marks.has(id) : id === st.sel);
  function shownIds() {
    const out = [];
    const n = st.rows?.n ?? 0;
    for (let i = 0; i < n; i++) { const id = st.telegrams.at(st.rows.at(i))?.id; if (id !== undefined) out.push(id); }
    return out;
  }
  function selectionChanged({ ids, active, anchor, source }) {
    if (st.muteSel) return;
    if (active !== null) st.sel = active;
    st.anchor = anchor;
    st.marks = source === 'context' && ids.length === 1 ? null : new Set(ids);
    clearTimeout(st.navTimer);
    st.navTimer = 0;
    if (st.navSoon) st.navTimer = setTimeout(() => { st.navTimer = 0; ctx.renderProps?.(); }, NAV_IDLE_MS);
    else ctx.renderProps?.();
  }
  function plainChosen(id) {
    st.marks = null;
    const tg = st.telegrams.at(indexOfId(id));
    if (tg?.id === id && tg.group && !isBus()) takeGa(gaAddressText(tg.dst, st.names.style));
  }
  function rowMenu(id, e) {
    const tg = st.telegrams.at(indexOfId(id));
    if (tg?.id !== id || !tg.group || isBus()) return;
    e.preventDefault();
    st.rowMenu ??= createContextMenu();
    st.rowMenu.open([{ action: 'take-ga', icon: 'arrow-down-bold-outline', label: t('Ins Sendefeld übernehmen'), gesture: 'click' }], e.clientX, e.clientY,
      (a) => { if (a === 'take-ga') takeGa(gaAddressText(tg.dst, st.names.style)); }, { target: e.target });
  }
  function resetSelection() {
    st.muteSel = true;
    try { st.selection?.clear(); } finally { st.muteSel = false; }
    st.sel = null; st.marks = null; st.anchor = null;
  }
  function createSelection(box) {
    st.selection?.destroy();
    st.selection = createTableSelection(box, { attr: 'data-telegram', parseId: Number, order: shownIds, keys: false, onChange: selectionChanged, onActivate: (id) => plainChosen(id), onContextMenu: rowMenu });
    const ids = st.marks ? [...st.marks] : st.sel !== null ? [st.sel] : [];
    st.muteSel = true;
    try { st.selection.set({ ids, anchor: st.anchor, active: ids.length ? st.sel : null }); } finally { st.muteSel = false; }
    box.addEventListener('click', (e) => { if (e.target?.closest?.('tr[data-telegram]')) box.focus({ preventScroll: true }); });
  }

  function onTableKey(e) {
    const box = e.currentTarget;
    if (e.defaultPrevented || inField(e.target) || !st.rows || !st.selection) return;
    const rowH = st.rowH ?? ROW_H;
    const headH = st.headH ?? HEAD_H;
    const viewH = box.clientHeight || VIEW_H;
    if (isSelectAll(e)) { e.preventDefault(); st.navSoon = false; st.selection.selectAll(); return; }
    const to = monitorNavIndex(e, selectedRow(), st.rows.n, pageRows(viewH, headH, rowH), true);
    if (to === null) return;
    e.preventDefault();
    const tgt = st.telegrams.at(st.rows.at(to));
    if (!tgt) return;
    st.navSoon = e.repeat;
    st.selection.moveTo(tgt.id, { shift: e.shiftKey });
    st.navSoon = false;
    const top = scrollTopFor(to, box.scrollTop, viewH, rowH, headH);
    if (top !== box.scrollTop) box.scrollTop = top;
    if (st.rows.n > VIRTUAL_MIN) redrawTable('scroll');
    if (box.scrollTop !== top) box.scrollTop = top;
    if (!e.shiftKey) plainChosen(tgt.id);
  }

  function exportIndexes() {
    const out = [];
    const n = st.rows?.n ?? 0;
    for (let i = 0; i < n; i++) {
      const ix = st.rows.at(i);
      if (!st.marks?.size || st.marks.has(st.telegrams.at(ix)?.id)) out.push(ix);
    }
    return out;
  }
  function exportAs(kind) {
    if (!st.rows) return;
    const ixs = exportIndexes();
    const mode = isBus() ? 'bus' : 'group';
    let blob;
    let name;
    if (kind === 'ets') {
      const connectionName = st.status?.connection?.name || '';
      const { startedAt, stoppedAt, host, link } = st.status ?? {};
      blob = new Blob([toEtsXml({ telegrams: ixs.map((ix) => st.telegrams.at(ix)), connectionName, mode, start: startedAt, stop: stoppedAt, host, link })], { type: 'application/xml;charset=utf-8' });
      name = exportFileName(mode, 'xml');
    } else {
      const cs = columnState(storeKey(), columnsNow(), DEFAULT_SORT);
      const byKey = new Map(columnsNow().map((c) => [c.key, c]));
      const columns = cs.order.filter((k) => !cs.hidden.has(k) && byKey.has(k)).map((k) => byKey.get(k));
      blob = new Blob([toCsv(columns, ixs.map((ix) => cellsAt(ix)))], { type: 'text/csv;charset=utf-8' });
      name = exportFileName(mode, 'csv');
    }
    saveBlob(blob, name);
  }

  function onScroll() {
    if (st.scrollFrame) return;
    st.scrollFrame = requestAnimationFrame(() => {
      st.scrollFrame = 0;
      const box = q('.diag-telegrams');
      const win = st.win;
      if (!box || !win || !st.rows || st.rows.n <= VIRTUAL_MIN) return;
      const rowH = st.rowH ?? ROW_H;
      const first = Math.floor(box.scrollTop / rowH);
      const last = Math.ceil((box.scrollTop + (box.clientHeight || VIEW_H)) / rowH);
      const end = win.top + win.count;
      if ((first < win.top + WINDOW_MARGIN && win.top > 0) || (last > end - WINDOW_MARGIN && end < st.rows.n)) redrawTable('scroll');
    });
  }

  function redrawProjects() {
    const btn = st.prjTools?.querySelector('#diag-project');
    if (!btn || !st.host?.isConnected) return;
    const list = projects();
    const want = defaultProject();
    if (want !== null && want !== st.project) {
      if (want && st.projectChosen && st.project === '') st.projectChosen = false;
      useProject(want);
      st.openIds = list.map((p) => p.id);
      redrawProjects();
      return;
    }
    st.openIds = list.map((p) => p.id);
    const cur = projectChoices().find((c) => c.id === (st.project ?? '')) ?? projectChoices()[0];
    btn.querySelector('.diag-project-icon').className = `mdi mdi-${cur.icon} diag-project-icon`;
    btn.querySelector('.diag-project-label').textContent = cur.name;
    btn.disabled = !list.length;
    btn.title = list.length ? t('Projekt für Namen und Datentypen der Diagnose') : t('Kein Projekt geöffnet');
  }
  function syncProjects() {
    if (!st.host?.isConnected) { const want = defaultProject(); const id = want !== null ? want : st.project; if (id !== undefined) lastValues.report(id); }
    redrawProjects();
  }

  const dptValues = (id) => (st.projectDpts ?? []).find((d) => d.id === id)?.values ?? null;

  function renderDptSelect(r) {
    if (!r) { for (const x of st.sendRows ?? []) renderDptSelect(x); return; }
    const sel = r.dptSel;
    if (!sel) return;
    const g = gaEntry(r);
    const bitsById = new Map((st.projectDpts ?? []).map((d) => [d.id, d.bits]));
    const bits = g ? gaSizeBits(st.gaLen?.[g.id], g.dpt, bitsById) : null;
    const choices = dptChoices(st.projectDpts).filter((c) => dptFitsBits(c.id, bits, bitsById));
    if (!choices.some((c) => c.id === r.dpt)) r.dpt = choices.find((c) => c.id === DEFAULT_DPT)?.id ?? choices[0]?.id ?? DEFAULT_DPT;
    r.dptLabels = new Map(choices.map((c) => [c.id, c.label]));
    sel.setOptions(choices.map((c) => ({ value: c.id, label: c.label })));
    sel.value = r.dpt;
    r.dptInput?.update({ dpt: r.dpt, values: dptValues(r.dpt) });
    layoutSend(r);
  }
  function layoutSend(r) {
    const kind = r.dim?.update(r.dpt) ?? null;
    r.node?.classList.toggle('is-dim', !!kind);
    layoutDirect(r, kind);
    if (r.dptSel) r.dptSel.title = r.dptLabels?.get(r.dpt) ?? '';
    const chars = dptValueChars(r.dpt, dptValues(r.dpt));
    if (chars === null) r.node?.style.removeProperty('--diag-value-w'); else r.node?.style.setProperty('--diag-value-w', `calc(${chars}ch + 16px)`);
  }

  function layoutDirect(r, dim) {
    const values = dptValues(r.dpt);
    const texts = [0, 1].map((n) => (values ?? []).find((x) => Number(x.value) === n)?.text || String(n));
    let list = dim ? null : directValues(r.dpt, texts, values, { codable: dptCodable(r.dpt) });
    if (list?.some((v) => v.hold)) list = null;
    const bit = list?.length === 2 && list[0].raw === 0 && list[1].raw === 1;
    r.direct = list && !bit ? list : null;
    r.node?.classList.toggle('is-bit', !!bit);
    r.sendBtn?.classList.toggle('diag-split', !!r.direct);
    if (r.drop) r.drop.hidden = !r.direct;
    if (!r.bits) return;
    const sig = bit ? list.map((v) => v.label).join('') : '';
    if (r.bitsSig === sig) return;
    r.bitsSig = sig;
    const off = sendOff(r);
    r.bits.replaceChildren(...(bit ? list.map((v) => {
      const b = el('button', 'msg-btn', { type: 'button', 'data-raw': String(v.raw), title: t('Senden: {wert}', { wert: v.label }), text: v.label });
      b.disabled = off;
      b.addEventListener('click', () => sendDirect(r, v));
      return b;
    }) : []));
  }

  function redraw(mode = 'rebuild') {
    if (isScan()) { redrawProjects(); scanView().rerender(); return; }
    redrawProjects();
    redrawBar();
    redrawTable(mode);
    redrawSend();
  }

  function projectChoices() {
    const list = projects();
    return [{ id: '', icon: NO_PROJECT_ICON, name: list.length ? t('Kein Projekt (Rohdaten)') : t('Kein Projekt geöffnet (Rohdaten)') },
      ...list.map((p) => ({ id: p.id, icon: PROJECT_ICON, name: p.name }))];
  }
  function projectTools() {
    if (st.prjTools?.isConnected) return st.prjTools;
    st.prjMenu?.destroy();
    st.prjMenu = createToolMenu();
    const prj = el('button', 'tool-btn diag-project', { type: 'button', id: 'diag-project', title: t('Projekt für Namen und Datentypen der Diagnose'),
      'aria-label': t('Projekt'), 'aria-haspopup': 'menu', 'aria-expanded': 'false' },
    el('span', 'mdi diag-project-icon', { 'aria-hidden': 'true' }), el('span', 'diag-project-label'),
    el('span', 'mdi mdi-chevron-down diag-project-chevron', { 'aria-hidden': 'true' }));
    prj.addEventListener('click', (e) => {
      if (st.prjMenu.isOpen(prj)) { st.prjMenu.close(); return; }
      const items = projectChoices().map((c) => ({ kind: `p:${c.id}`, label: c.name, icon: c.icon }));
      st.prjMenu.open({ items, anchor: prj, owner: prj, selected: `p:${st.project ?? ''}`, check: true, cls: 'tool-menu-split connection-menu',
        minWidth: prj.getBoundingClientRect().width, focus: e.detail === 0,
        onPick: (kind) => { st.projectChosen = true; useProject(kind.slice(2)); } });
    });
    st.prjTools = el('span', 'diag-project-tools', { id: 'diag-project-tools', hidden: true }, prj);
    const bar = document.querySelector('.shell-toolbar');
    const conn = bar?.querySelector('#connection-tools');
    if (conn) conn.before(st.prjTools); else bar?.append(st.prjTools);
    return st.prjTools;
  }
  function showTools(on) {
    if (!on && !st.prjTools) return;
    projectTools().hidden = !on;
  }

  function buildTools() {
    const btn = (action, icon, text, title) => el('button', 'tool-btn', { type: 'button', 'data-action': action, ...(title && { title }) }, el('span', `mdi mdi-${icon}`), el('span', 'tool-btn-text', { text }));
    st.toggle = createRunToggle({ action: 'toggle', startText: t('Start'), stopText: t('Stopp'), onStart: start, onStop: stop,
      startTitle: isBus() ? t('Busmonitor starten') : t('Mitlesen starten'), stopTitle: isBus() ? t('Busmonitor beenden') : t('Mitlesen beenden') });
    const clr = btn('clear', 'delete-outline', t('Leeren'), t('Alle Telegramme aus der Liste entfernen'));
    st.toggle.element.dataset.fitPrio = '2';
    clr.dataset.fitPrio = '1';
    clr.addEventListener('click', clear);
    const exp = el('button', 'tool-btn tool-btn-menu', { type: 'button', 'data-action': 'export', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: t('Markierte Telegramme exportieren, ohne Markierung alle angezeigten') },
      el('span', 'mdi mdi-export-variant'), el('span', 'tool-btn-text', { text: t('Exportieren') }), el('span', 'mdi mdi-chevron-down tool-btn-menu-chevron', { 'aria-hidden': 'true' }));
    exp.disabled = !st.telegrams.length;
    exp.addEventListener('click', (e) => {
      if (exportMenu.isOpen(exp)) { exportMenu.close(); return; }
      exportMenu.open({ items: [{ kind: 'csv', label: t('CSV'), icon: 'file-delimited-outline' }, { kind: 'ets', label: t('ETS6-XML'), icon: 'file-code-outline' }],
        anchor: exp, owner: exp, focus: e.detail === 0, onPick: exportAs });
    });
    const search = el('div', 'search-box', {}, el('input', '', { type: 'text', id: 'diag-filter', placeholder: t('Suchen'), spellcheck: 'false', ...NO_AUTOFILL }));
    st.search?.destroy();
    st.costlyShown = false;
    st.search = createSearchBox(search, { theme: 'diagnose', themeFields: [...BUS_FIELDS, ...GROUP_FIELDS.filter((g) => !BUS_FIELDS.some((b) => b.key === g.key))], value: st.filter, fields: fieldsNow(), gaStyle: st.names.style, onChange: (v, query) => {
      st.filter = v;
      if (query) st.compiled = { text: normText(), area: st.area, style: st.names.style, query };
      clearTimeout(st.filterTimer);
      if (st.telegrams.length > 20000) st.filterTimer = setTimeout(() => redrawTable(), 200); else redrawTable();
    } });
    st.connSel?.destroy();
    const connHost = el('span', 'diag-conn-host');
    st.connSel = createMonitorConnectionSelect(connHost, {
      mode: isBus() ? 'busmon' : 'group', getState: async () => {
        const s = await ctx.config.api.diagnostics.state();
        offerBackboneKey(s);
        return s;
      },
      setConnection: (key) => api().setConnection(key),
      onError: (msg) => failNow(msg), shown: () => shown(),
      onManage: () => { ctx.settingsArea = 'connections'; if (location.hash === '#/settings/connections') ctx.route(); else location.hash = '#/settings/connections'; },
    });
    return [st.toggle.element, clr, exp,
      el('span', 'spacer'), search, el('span', 'tool-sep'), connHost];
  }

  const gaListItems = () => suggestItems({ gas: st.names.gas, recent: recentGas(st.project) });
  function openGaList(r) {
    if (!r.gaPick) return;
    const items = gaListItems();
    if (!items.length) return;
    const split = items.some((x) => x.separator);
    let recent = true;
    const options = [];
    for (const x of items) {
      if (x.separator) { recent = false; continue; }
      const addr = gaAddressText(x.ga, st.names.style);
      options.push({ value: addr, label: `${addr} ${st.names.gas.get(x.ga)?.name ?? ''}`.trim(), ...(split && { group: recent ? t('Zuletzt benutzt') : t('Alle Gruppenadressen') }) });
    }
    r.gaRecent = new Set(items.filter((x) => x.recent).map((x) => gaAddressText(x.ga, st.names.style)));
    r.gaPick.setOptions(options);
    r.gaPick.open();
  }
  const gaFilter = (r) => (query) => {
    if (query.trim() === '') return (o) => r.gaRecent?.has(o.value) ?? false;
    const hit = suggestFilter(query, SUGGEST_GA_FIELDS, st.names.style);
    return (o) => hit((k) => (k === 'ga' ? o.value : st.names.gas.get(parseGroupAddress(o.value))?.name || undefined));
  };
  const submitGa = (r) => (query) => {
    const n = gaOf(query);
    if (n === null) return false;
    takeGa(gaAddressText(n, st.project ? st.names.style : 'ThreeLevel'), r);
    return true;
  };
  function makeGaField(r, style, text) {
    r.gaPick?.destroy();
    const ga = createGaInput({ style, value: text, onInput: (v) => onGaInput(r, v), drop: { title: t('Liste öffnen'), onClick: () => { if (r.gaPick.isOpen()) r.gaPick.close(); else openGaList(r); } } });
    r.gaInput = ga;
    r.gaStyle = style;
    r.ga = ga.getValue();
    ga.element.id = `diag-ga-${r.id}`;
    ga.element.classList.add('diag-ga');
    ga.element.setAttribute('aria-labelledby', 'diag-head-ga');
    r.gaPick = createUiSelect(null, { anchor: ga.element, attrs: { 'aria-label': t('Gruppenadresse') }, filter: gaFilter(r), popCls: 'diag-ga-pop', popMinWidth: 280,
      onSubmit: submitGa(r), emptyText: (q) => (q.trim() === '' ? t('Suchbegriff eingeben') : t('Keine Treffer')), onChange: (addr) => takeGa(addr, r), onRefocus: () => ga.focusEdge(),
      onOpen: () => ga.setDropOpen(true), onClose: () => ga.setDropOpen(false) });
    ga.setDropDisabled(!gaListItems().length);
    ga.element.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && !e.defaultPrevented && !r.gaPick.isOpen()) { e.preventDefault(); openGaList(r); } });
    return ga.element;
  }
  function syncGaStyle(r) {
    const style = st.project ? st.names.style : 'ThreeLevel';
    const field = r.gaInput?.element;
    if (!field || r.gaStyle === style) return;
    const n = parseGroupAddress(r.ga);
    field.replaceWith(makeGaField(r, style, n !== null ? gaAddressText(n, style) : ''));
    r.gaKey = gaEntry(r)?.id ?? '';
    renderDptSelect(r);
  }

  const iconButton = (action, icon, title) => el('button', 'msg-btn diag-icon-btn', { type: 'button', 'data-action': action, title, 'aria-label': title }, el('span', `mdi ${icon}`, { 'aria-hidden': 'true' }));
  const ensureSendRows = () => (st.sendRows ??= [newSendRow()]);
  function newSendRow() {
    const r = { id: ++rowSeq.n, ga: '', dpt: DEFAULT_DPT, gaKey: '', gaRecent: null, gaStyle: null, gaInput: null, gaPick: null, dimGa: 0 };
    const ga = makeGaField(r, st.project ? st.names.style : 'ThreeLevel', '');
    r.dptSel = uiSelect('tool-select diag-dpt', { id: `diag-dpt-${r.id}`, 'aria-labelledby': 'diag-head-dpt' });
    r.dptSel.addEventListener('change', () => { r.dpt = r.dptSel.value; r.dptInput?.update({ dpt: r.dpt, values: dptValues(r.dpt) }); layoutSend(r); redrawSend(); });
    r.dptInput = createDptInput({ dpt: r.dpt, values: dptValues(r.dpt), onEnter: () => send('write', r), unitInside: true });
    r.dim = createDimKeys({ dpt: r.dpt, id: `diag-${r.id}`, press: (raw) => dimPress(raw, r), release: (raw) => dimSend(raw, r.dimGa) });
    r.write = iconButton('write', 'mdi-pencil-outline', t('Senden: GroupValue_Write mit dem Wert'));
    r.write.addEventListener('click', () => send('write', r));
    r.read = iconButton('read', 'mdi-eye-outline', t('Lesen: GroupValue_Read an die Gruppenadresse'));
    r.read.addEventListener('click', () => send('read', r));
    r.recv = el('input', 'dpt-field diag-recv', { type: 'text', readonly: true, 'aria-labelledby': 'diag-head-recv', title: t('Zuletzt empfangener Wert dieser Gruppenadresse'), ...NO_AUTOFILL });
    const add = el('button', 'add-dialog-rowbtn', { type: 'button', title: t('Zeile darunter einfügen'), 'aria-label': t('Zeile darunter einfügen'), 'data-row': 'add' }, el('span', 'mdi mdi-plus', { 'aria-hidden': 'true' }));
    add.addEventListener('click', () => insertSendRow(r));
    r.remove = el('button', 'add-dialog-rowbtn', { type: 'button', title: t('Zeile entfernen'), 'aria-label': t('Zeile entfernen'), 'data-row': 'remove' }, el('span', 'mdi mdi-delete-outline', { 'aria-hidden': 'true' }));
    r.remove.addEventListener('click', () => removeSendRow(r));
    r.bits = el('span', 'diag-direct', { 'data-send-kind': 'bit' });
    r.drop = el('button', 'msg-btn diag-drop-btn', { type: 'button', title: t('Wert direkt senden'), 'aria-label': t('Wert direkt senden'), 'aria-haspopup': 'menu', 'aria-expanded': 'false', hidden: true }, el('span', 'mdi mdi-chevron-down', { 'aria-hidden': 'true' }));
    r.drop.addEventListener('click', (e) => {
      if (directMenu.isOpen(r.drop)) { directMenu.close(); return; }
      const items = r.direct.map((v, i) => ({ kind: String(i), label: v.label, icon: 'pencil-outline' }));
      directMenu.open({ items, anchor: r.sendBtn, owner: r.drop, focus: e.detail === 0, onPick: (kind) => { sendDirect(r, r.direct[Number(kind)]); } });
    });
    r.sendBtn = el('span', 'diag-sendbtn', {}, r.write, r.drop);
    r.node = el('div', `diag-sendrow${dimKind(r.dpt) ? ' is-dim' : ''}`, {},
      el('span', '', {}, ga), el('span', 'diag-dpt-box', {}, r.dptSel),
      el('span', 'diag-cell', {}, el('span', 'diag-value-box', { 'data-send-kind': 'plain' }, r.dptInput.element), el('span', 'diag-dim-box', { 'data-send-kind': 'dim' }, r.dim.select, r.dim.keys), r.bits, r.sendBtn),
      el('span', 'diag-cell', {}, r.recv, r.read),
      el('span'), el('span', 'add-dialog-rowbtns', {}, add, r.remove));
    r.node.addEventListener('focusin', () => { st.sendFocus = r; });
    renderDptSelect(r);
    return r;
  }
  function syncRowButtons() {
    const rows = st.sendRows ?? [];
    for (const r of rows) r.remove.style.visibility = rows.length < 2 ? 'hidden' : '';
  }
  function insertSendRow(after) {
    const rows = ensureSendRows();
    const r = newSendRow();
    rows.splice(rows.indexOf(after) + 1, 0, r);
    after.node.after(r.node);
    syncRowButtons();
    redrawSend();
    r.gaInput?.focusEdge();
  }
  function removeSendRow(r) {
    const rows = ensureSendRows();
    if (rows.length < 2) return;
    const i = rows.indexOf(r);
    if (i < 0) return;
    rows.splice(i, 1);
    if (st.sendFocus === r) st.sendFocus = null;
    r.node.remove();
    destroySendRow(r);
    syncRowButtons();
    (rows[Math.min(i, rows.length - 1)].gaInput)?.focusEdge();
  }
  function destroySendRow(r) { if (directMenu?.isOpen(r.drop)) directMenu.close(); r.dim?.destroy(); r.gaPick?.destroy(); }

  function buildSendBox() {
    const rows = ensureSendRows();
    const head = el('div', 'diag-sendrow diag-sendhead', {}, ...[['ga', t('Gruppenadresse')], ['dpt', t('Datenpunkttyp')], ['val', t('Senden')], ['recv', t('Empfangen')], ['', ''], ['rows', t('Reihen')]]
      .map(([k, text]) => el('span', '', { ...(k && { id: `diag-head-${k}` }), text })));
    const box = el('div', 'diag-sendlist', {}, head, ...rows.map((r) => r.node));
    syncRowButtons();
    return box;
  }

  function render(host, { refresh = true } = {}) {
    st.host = host;
    st.table = null;
    const prevFrame = st.frame;
    prevFrame?.destroy();
    const frame = createViewFrame({ icon: 'stethoscope', title: t('Diagnose'), cls: `diag-frame${isBus() ? ' is-busmon' : ''}${isScan() ? ' is-scan' : ''}${st.area === 'groupmonitor' || isBus() ? ' is-monitor' : ''}${st.area === 'device' ? ' is-device' : ''}`, selected: st.area, tools: isScan() ? (st.connSel?.destroy(), st.connSel = null, scanView().tools()) : buildTools(),
      items: AREAS.map((a) => ({ ...a, title: t(a.title) })), onSelect: (id) => {
        if (id === st.area) return;
        switchArea(id);
        ctx.renderDiagnosticsContext?.();
        render(host);
        ctx.renderProps?.();
        ctx.navigateArea?.('diagnostics', diagKeyOf(id));
      } });
    st.frame = frame;
    if (isScan()) frame.main.append(...scanView().main());
    else frame.main.append(...(isBus() ? [] : [buildSendBox()]), el('div', 'diag-telegrams diag-scroll'), el('div', 'cat-bottom diag-bottom', {}, el('span', 'diag-count')));
    host.replaceChildren(frame.element);
    frame.restoreNavFocus(prevFrame);
    const telegrams = q('.diag-telegrams');
    telegrams?.addEventListener('scroll', onScroll, { passive: true });
    st.selection?.destroy();
    st.selection = null;
    if (telegrams) telegrams.tabIndex = isScan() ? -1 : 0;
    if (telegrams && !isScan()) {
      telegrams.addEventListener('keydown', onTableKey);
      createSelection(telegrams);
    }
    showTools(true);
    if (isScan()) { scanView().mount(frame.element); redrawProjects(); if (refresh && st.project) useProject(st.project, { keep: true }); return; }
    redraw();
    if (refresh && st.project && (st.names.gas.size || st.names.devices.size)) useProject(st.project, { keep: true });
    if (!st.polling) poll();
  }

  function details(tg) {
    const c = telegramCells(tg, st.names, st.projectDpts);
    const ga = tg.group ? st.names.gas.get(tg.dst) : null;
    return el('div', 'details', {},
      el('header', 'details-head', {}, el('h2', '', { text: `${c.dst}${c.dstName ? ` ${c.dstName}` : ''}` }), el('div', 'muted', { text: c.type })),
      dsec(t('Telegramm'), [[t('Nummer'), c.id], [t('Zeit'), c.time], [t('Dienst'), c.dir], [t('Nachrichtentyp'), MESSAGE_TEXT[tg.kind] ?? null], [t('Typ'), c.type], [t('Priorität'), c.prio],
        [t('Wiederholung'), tg.repeat ? t('Ja') : t('Nein')], [t('Rahmenformat'), tg.extended === undefined ? null : t(FORMAT_TEXT[tg.extended ? 'extended' : 'standard'])], [t('Routing-Zähler'), c.hops]]),
      dsec(t('Adressen'), [[t('Quelladresse'), c.src], [t('Quellname'), c.srcName], [t('Zieladresse'), c.dst], [t('Zielname'), c.dstName],
        [t('Gebäudefunktion'), c.func], [t('Gebäudeteil'), c.part], [t('Gebäudeteil Quelle'), c.srcPart]]),
      dsec(t('Wert'), [[t('Datentyp'), c.dpt], [t('Wert'), secureHidden(tg) ? '' : telegramValue(tg, ga?.dpt, valuesOf(st.projectDpts, ga?.dpt), uiLang()).text], [t('Rohdaten'), rawText(tg.data)], ...flagRows(tg, ga?.dpt)]),
      dsec(t('Gesicherte Daten'), secureRows(tg)),
      dsec(t('Dienstdaten'), serviceRows(tg)));
  }
  function info(tg) {
    return el('div', 'details', {},
      el('header', 'details-head', {}, el('h2', '', { text: t('Telegramm {n}', { n: tg.id }) }), el('div', 'muted', { text: t('cEMI-Rahmen') })),
      dsec(t('cEMI'), [[t('Rahmen'), tg.raw], [t('Art'), tg.kind], [t('APCI'), tg.apci === null ? '' : `0x${tg.apci.toString(16).padStart(3, '0')}`],
        [t('Kurze Daten (≤ 6 Bit)'), tg.small ? t('Ja') : t('Nein')]]));
  }
  const connState = (s) => (!s?.running ? t('Angehalten') : s.connected ? t('Verbunden') : s.waiting ? t('Wartet auf die Schnittstelle …') : t('Verbinde …'));
  function stats() {
    const s = st.status;
    const count = (f) => st.telegrams.count(f);
    const kind = s?.connection ? (s.connection.kind === 'routing' ? t('Routing') : t('Tunnel')) : '';
    return el('div', 'details', {},
      el('header', 'details-head', {}, el('h2', '', { text: t('Gruppenmonitor') }), el('div', 'muted', { text: t('Statistik') })),
      dsec(t('Verbindung'), [[t('Zustand'), connState(s)], [t('Name'), s?.connection?.name ?? ''],
        [t('Art'), kind], [t('Individualadresse'), s?.connection?.ia ?? '']]),
      dsec(t('Telegramme'), [[t('Gesamt'), st.telegrams.length], [t('vom Bus'), count((x) => x.dir === 'in')], [t('zum Bus'), count((x) => x.dir === 'out')],
        ['GroupValue_Write', count((x) => x.service === 'write')], ['GroupValue_Read', count((x) => x.service === 'read')], ['GroupValue_Response', count((x) => x.service === 'response')]]));
  }

  const yesNo = (v) => (v ? t('Ja') : t('Nein'));
  const MESSAGE_TEXT = { ind: 'L_Data.ind', con: 'L_Data.con', req: 'L_Data.req' };
  const FORMAT_TEXT = { standard: N_('Standardrahmen'), extended: N_('Erweiterter Rahmen'), poll: N_('Abfrage (Poll)') };
  const ROW_LABELS = {
    Address: N_('Adresse'), Count: N_('Anzahl'), MemoryData: N_('Speicherdaten'), ObjectIndex: N_('Objektindex'), PropertyId: N_('Eigenschafts-ID'), PropertyName: N_('Eigenschaftsname'),
    NumberOfElements: N_('Anzahl Elemente'), StartIndex: N_('Startindex'), PropertyData: N_('Eigenschaftsdaten'), PropertyIndex: N_('Eigenschaftsindex'), ObjectType: N_('Objekttyp'),
    ObjectName: N_('Objektname'), ObjectTypeName: N_('Objekttypname'), Instance: N_('Instanz'), ResultCode: N_('Ergebniscode'), Command: N_('Befehl'), CommandData: N_('Befehlsdaten'),
    EraseCode: N_('Löschcode'), ChannelNumber: N_('Kanalnummer'), Error: N_('Fehler'), ProcessTime: N_('Prozesszeit'), DescriptorType: N_('Deskriptortyp'), DescriptorData: N_('Deskriptordaten'),
    Key: N_('Zugangsschlüssel'), Level: N_('Zugriffsstufe'), DataType: N_('Property-Datentyp'), MaxSize: N_('Maximale Größe'), SerialNumber: N_('Geräte-Seriennummer'), TestInfo: N_('Prüfinformation'),
    SourceSeqNr: N_('Quell-Sequenznummer'), TargetSeqNr: N_('Ziel-Sequenznummer'), TargetSerialNumber: N_('Zielseriennummer'), Challenge: N_('Challenge'),
  };
  const SECURE_STATUS = { ok: N_('erfolgreich'), noKey: N_('kein Schlüssel'), error: N_('Fehler'), unverified: N_('nicht prüfbar') };
  const isPropertyService = (tg) => /^Property(Value|Description)_/.test(tg.serviceName ?? apciName(tg.apci)?.name ?? '');
  const rowOf = ([k, v]) => [t(ROW_LABELS[k] ?? k), v];
  function objectTypeOf(tg) {
    const idx = tg.fields?.objectIndex ?? (isPropertyService(tg) ? tg.data?.[0] : undefined);
    if (idx === 0) return 0;
    if (idx === undefined) return null;
    const pair = (a) => (a.src === tg.src && a.dst === tg.dst) || (a.src === tg.dst && a.dst === tg.src);
    for (let i = indexOfId(tg.id) - 1, n = 0; i >= 0 && n < 20000; i--, n++) {
      const x = st.telegrams.at(i);
      if (x?.apci === 0x3d6 && x.data?.length >= 6 && x.data[0] === idx && x.data[1] === 1 && pair(x)) return (x.data[4] << 8) | x.data[5];
    }
    return null;
  }
  const FLAG_LABEL = { fault: N_('Fehler (F)'), workingDay: N_('Arbeitstag (WD)'), noWorkingDay: N_('Arbeitstag-Feld ungültig (NWD)'), noYear: N_('Jahr ungültig (NY)'),
    noDate: N_('Monat und Tag ungültig (ND)'), noDayOfWeek: N_('Wochentag ungültig (NDoW)'), noTime: N_('Uhrzeit ungültig (NT)'), summerTime: N_('Sommerzeit (SUTI)'),
    clockQuality: N_('Uhr mit externem Sync-Signal (CLQ)') };
  const flagRows = (tg, dpt) => (secureHidden(tg) ? [] : dateTimeFlags(dpt, tg.data) ?? []).map((f) => [t(FLAG_LABEL[f.key]), yesNo(f.set)]);
  function secureRows(tg) {
    const s = tg.secure;
    if (!s) return [];
    const status = [t('Entschlüsselungsstatus'), t(SECURE_STATUS[s.status] ?? SECURE_STATUS.error)];
    if (s.kind !== 'data') return [[t('Sind Daten gesichert'), t('Ja')], ...(s.status === 'ok' ? [] : [status])];
    const rows = [[t('Sind Daten gesichert'), t('Ja')], [t('SecureSequenceNumber'), s.seq ?? ''], status];
    if (s.status === 'ok') rows.push([t('Entschlüsselter Dienst'), tg.serviceName ?? '']);
    return rows;
  }
  function serviceRows(tg) {
    if (tg.secure && tg.secure.kind !== 'data') return (syncDetail(tg.secure)?.rows ?? []).map(rowOf);
    if (secureHidden(tg)) return [];
    const d = serviceDetail(tg, { objectType: isPropertyService(tg) ? objectTypeOf(tg) : null });
    if (d) return d.rows.map(rowOf);
    return tg.fields?.newAddress !== undefined ? [[t('Neue Individualadresse'), iaText(tg.fields.newAddress)]] : [];
  }
  function busDetails(tg) {
    const c = busmonCells(tg, st.names, st.projectDpts, ackAt(indexOfId(tg.id)));
    const ga = tg.group && !tg.broadcast ? st.names.gas.get(tg.dst) : null;
    const head = tg.frameKind === 'ack' ? c.type : `${c.dst}${c.dstName ? ` ${c.dstName}` : ''}`;
    const frame = tg.frameKind === 'frame' || tg.frameKind === 'poll';
    return el('div', 'details', {},
      el('header', 'details-head', {}, el('h2', '', { text: head }), el('div', 'muted', { text: c.type })),
      dsec(t('Rahmen'), [[t('Nummer'), c.id], [t('Zeit'), c.time], [t('Dienst'), c.dir], [t('Nachrichtentyp'), tg.frameKind === 'frame' ? (tg.via === 'routing' ? 'L_Data.ind' : 'L_Busmon.ind') : null], [t('Typ'), c.type], [t('Bestätigung'), c.ack], [t('Priorität'), c.prio],
        [t('Wiederholung'), frame ? yesNo(tg.repeat) : null], [t('Routing-Zähler'), c.hops], [t('Rahmenformat'), tg.format ? t(FORMAT_TEXT[tg.format]) : null],
        [t('Transportdienst'), tg.transport], [t('Folgenummer'), tg.seq]]),
      frame ? dsec(t('Adressen'), [[t('Quelladresse'), c.src], [t('Quellname'), c.srcName], [t('Zieladresse'), c.dst], [t('Zielname'), c.dstName],
        [t('Gebäudefunktion'), c.func], [t('Gebäudeteil'), c.part], [t('Gebäudeteil Quelle'), c.srcPart]]) : null,
      frame ? dsec(t('Wert'), [[t('Datentyp'), c.dpt], [t('Wert'), tg.service === 'other' || secureHidden(tg) ? '' : telegramValue(tg, ga?.dpt, valuesOf(st.projectDpts, ga?.dpt), uiLang()).text],
        [t('Rohdaten'), rawText(tg.data)], ...(tg.service === 'other' ? [] : flagRows(tg, ga?.dpt))]) : null,
      dsec(t('Gesicherte Daten'), secureRows(tg)),
      dsec(t('Dienstdaten'), serviceRows(tg)));
  }
  function busInfo(tg) {
    const s = tg.status;
    return el('div', 'details', {},
      el('header', 'details-head', {}, el('h2', '', { text: t('Rahmen {n}', { n: tg.id }) }), el('div', 'muted', { text: tg.via === 'routing' ? ROUTING_SERVICE : BUSMON_SERVICE })),
      dsec(t('Rohdaten'), [[t('Rahmen'), tg.frame], [t('cEMI'), tg.raw], [t('APCI'), tg.apci === null || tg.apci === undefined ? '' : `0x${tg.apci.toString(16).padStart(3, '0')}`],
        [t('Prüfoktett'), tg.fcsOk === null || tg.fcsOk === undefined ? null : tg.fcsOk ? t('korrekt') : t('falsch')],
        [t('Länge'), tg.lengthOk === null || tg.lengthOk === undefined ? null : tg.lengthOk ? t('korrekt') : t('falsch')]]),
      dsec(t('Status der Schnittstelle'), s ? [[t('Rahmenfehler'), yesNo(s.frameError)], [t('Bitfehler'), yesNo(s.bitError)], [t('Paritätsfehler'), yesNo(s.parityError)],
        [t('Überlauf'), yesNo(s.overflow)], [t('Verloren'), yesNo(s.lost)], [t('Sequenznummer'), s.seq]] : []),
      dsec(t('Zeitstempel'), [[t('Zeitstempel (Ticks)'), tg.timestamp], [t('Erweiterter Zeitstempel'), tg.timestamp32]]));
  }
  function busStats() {
    const s = st.status;
    const count = (f) => st.telegrams.count(f);
    const kind = s?.connection ? (s.connection.kind === 'routing' ? t('Routing') : t('Tunnel')) : '';
    const bad = (x) => x.fcsOk === false || x.lengthOk === false || Object.values(x.status ?? {}).some((v) => v === true);
    return el('div', 'details', {},
      el('header', 'details-head', {}, el('h2', '', { text: t('Busmonitor') }), el('div', 'muted', { text: t('Statistik') })),
      dsec(t('Verbindung'), [[t('Zustand'), connState(s)], [t('Name'), s?.connection?.name ?? ''], [t('Art'), kind]]),
      dsec(t('Rahmen'), [[t('Gesamt'), st.telegrams.length], [t('Rahmen'), count((x) => x.frameKind === 'frame' || x.frameKind === 'poll')], ['ACK', count((x) => x.ack === 'ack')],
        ['NAK', count((x) => x.ack === 'nak')], ['BUSY', count((x) => x.ack === 'busy')], [t('Fehlerhaft'), count(bad)]]));
  }
  function props(tab) {
    if (isScan()) return scanView().props(tab);
    if (tab === 'stats') return isBus() ? busStats() : stats();
    const tg = st.sel === null ? null : st.telegrams.at(indexOfId(st.sel));
    if (tg && tg.id !== st.sel) return emptyNote(isBus() ? t('Kein Rahmen gewählt') : t('Kein Telegramm gewählt'));
    if (!tg) return emptyNote(isBus() ? t('Kein Rahmen gewählt') : t('Kein Telegramm gewählt'));
    if (isBus()) return tab === 'info' ? busInfo(tg) : busDetails(tg);
    return tab === 'info' ? info(tg) : details(tg);
  }

  const areaTitle = () => t((AREAS.find((a) => a.id === st.area) ?? AREAS[0]).title);

  function openDevice(address) {
    switchArea('device');
    page.setAddress(address);
    ctx.renderDiagnosticsContext?.();
    if (st.host) render(st.host);
    ctx.renderProps?.();
    ctx.navigateArea?.('diagnostics', 'device', address);
  }
  function destroy() { clearTimeout(st.navTimer); st.selection?.destroy(); st.selection = null; st.rowMenu?.destroy(); st.rowMenu = null; exportMenu.destroy(); directMenu.destroy(); st.connSel?.destroy(); pageLife.abort(); for (const r of st.sendRows ?? []) destroySendRow(r); blink.leave(); blink.destroy(); page.destroy(); scan.destroy(); closeBackboneKeyPrompt(); clearBackboneStatus(); }

  return { render, props, showTools, areaTitle, switchArea, state: st, poll, start, stop, clear, send, readValues, writeValues, dptCodable, setProject: useProject, syncProjects, lastValues, scan, device: page, blink,
    openDevice, setDeviceAddress: (pa) => page.setAddress(pa), deviceAddress: () => page.address(), destroy };
}
