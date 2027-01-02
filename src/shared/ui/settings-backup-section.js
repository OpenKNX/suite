import { el, NO_AUTOFILL } from './dom.js';
import { t, locale, N_ } from './i18n.js';
import { uiSelect, labelSelect } from './ui-select.js';
import { numberSpinner, parseNumber, fieldEdits } from './number-spinner.js';
import { createInputButton, createPasswordInput } from './input-button.js';
import { openFolderDialog } from './folder-dialog.js';
import { isSettingsBackupValue } from '../core/settings-backup.js';

const SCOPES = [['settings', N_('Nur Einstellungen')], ['data', N_('Einstellungen, Kataloge und Uploads')], ['full', N_('Vollständig (groß, dauert lange)')]];
const EVERY = [['off', N_('Aus')], ['day', N_('Täglich')], ['week', N_('Wöchentlich')]];
const WEEKDAYS = [N_('Montag'), N_('Dienstag'), N_('Mittwoch'), N_('Donnerstag'), N_('Freitag'), N_('Samstag'), N_('Sonntag')].map((label, i) => [String(i + 1), label]);
const KEEP_DAYS = [1, 3650];
const FAILURES = {
  contentBusy: N_('Die Daten haben sich währenddessen geändert.'),
  unreachable: N_('Der Ordner war nicht erreichbar.'),
  notWritable: N_('In den Ordner konnte nicht geschrieben werden.'),
  diskFull: N_('Im Ordner war nicht genug Platz.'),
  notAbsolute: N_('Der Pfad des Ordners ist nicht vollständig.'),
  network: N_('Netzwerkadressen sind nicht möglich.'),
  insideData: N_('Der Ordner liegt im Datenordner oder enthält ihn.'),
  targetEmpty: N_('Im Ordner fehlen alle früheren Sicherungen, vielleicht ist das Laufwerk nicht eingebunden. „Jetzt sichern“ schreibt trotzdem hinein.'),
  password: N_('Das Passwort der Sicherung fehlt.'),
  plainOfEncrypted: N_('Eine Projektsicherung ist unverschlüsselt, das Projekt aber verschlüsselt.'),
  unknownFile: N_('Eine Datei ist kein lesbares Projekt.'),
  writeFailed: N_('Beim Schreiben ist ein Fehler aufgetreten.'),
};
export const failureText = (code) => t(Object.hasOwn(FAILURES, code) ? FAILURES[code] : FAILURES.writeFailed);

const moment = (iso) => {
  const d = new Date(iso);
  return { date: d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' }), time: d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) };
};

function failureLine({ at, code, step, name, created }) {
  if (!step) return t('Sicherung am {date}, {time} Uhr ausgefallen: {reason}', { ...moment(at), reason: failureText(code) });
  if (created && code === 'plainOfEncrypted') {
    const params = { name, date: moment(created).date };
    return name ? t('Projekt „{name}“: Die Sicherung vom {date} wurde nicht kopiert, weil sie unverschlüsselt ist, das Projekt aber verschlüsselt.', params)
      : t('Die Sicherung vom {date} wurde nicht kopiert, weil sie unverschlüsselt ist, das Projekt aber verschlüsselt.', params);
  }
  if (created && code === 'unknownFile') {
    const params = { name, date: moment(created).date };
    return name ? t('Projekt „{name}“: Die Sicherung vom {date} wurde nicht kopiert, weil die Datei nicht lesbar ist.', params)
      : t('Die Sicherung vom {date} wurde nicht kopiert, weil die Datei nicht lesbar ist.', params);
  }
  return t('Projektsicherungen wurden am {date} nicht kopiert: {reason}', { date: moment(at).date, reason: failureText(code) });
}

function parseTime(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text.trim()) ?? /^(\d{1,2})(\d{2})$/.exec(text.trim());
  const time = m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
  return isSettingsBackupValue('time', time) ? time : null;
}

export function createSettingsBackupModel(api) {
  const listeners = new Set();
  const flying = new Set();
  let pending = {};
  let data = null;
  let sent = 0;
  let applied = 0;
  let writes = 0;
  let ended = false;
  const emit = () => { for (const fn of [...listeners]) fn(); };

  async function load({ background = false } = {}) {
    const n = ++sent;
    const before = writes;
    const answer = await api.get(background ? { background: true } : undefined);
    if (ended) return;
    if (before !== writes || n < applied) { await load({ background: true }); return; }
    applied = n;
    data = answer;
    emit();
  }

  async function take(n, answer) {
    writes += 1;
    if (ended) return;
    if (n < applied) { await load({ background: true }).catch(() => {}); return; }
    applied = n;
    data = answer;
  }

  async function write(patch) {
    const n = ++sent;
    for (const [key, value] of Object.entries(patch)) if (key !== 'password') pending[key] = { value, n };
    emit();
    try { await take(n, await api.update(patch)); } finally {
      pending = Object.fromEntries(Object.entries(pending).filter(([, p]) => p.n !== n));
      emit();
    }
  }

  return {
    ready: () => data !== null,
    value: (key) => pending[key]?.value ?? data?.settings[key],
    saved: () => data?.settings ?? null,
    status: () => data?.status ?? { running: false },
    load,
    save(patch) {
      const work = write(patch);
      flying.add(work);
      const done = () => { flying.delete(work); };
      work.then(done, done);
      return work;
    },
    async settled() { while (flying.size) await Promise.allSettled([...flying]); },
    async run() {
      const n = ++sent;
      await take(n, await api.run());
      emit();
    },
    on(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    destroy() { ended = true; listeners.clear(); },
  };
}

export function renderSettingsBackupSection(ctx, { sectionHead, model = createSettingsBackupModel(ctx.config.api.settingsBackup), pollMs = 0 }) {
  const id = (name) => `suite-backup-${name}`;
  const fail = (e) => ctx.setStatus?.(e?.message ?? String(e), true);
  let ended = false;
  const syncs = [];

  const field = (name, label, control, { error = null } = {}) => {
    const lab = el('label', 'project-setting-label', { for: id(name), text: label });
    labelSelect(lab, control.querySelector('.ui-sel'));
    return el('div', 'project-setting', {}, lab, control, error);
  };
  const problem = (name, input) => {
    const node = el('p', 'settings-hint is-error', { id: `${id(name)}-error`, role: 'alert', hidden: true });
    return {
      node,
      show(e) {
        if (ended) { fail(e); return; }
        node.textContent = e.message;
        node.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', node.id);
      },
      clear() {
        node.hidden = true;
        node.textContent = '';
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      },
    };
  };
  const select = (name, options, { toValue = (v) => v, search } = {}) => {
    const sel = uiSelect('project-input project-select', { id: id(name) }, options.map(([value, label]) => ({ value, label: t(label) })), { search });
    sel.addEventListener('change', () => { model.save({ [name]: toValue(sel.value) }).catch(fail); });
    syncs.push((ready) => {
      sel.disabled = !ready;
      const value = String(model.value(name));
      if (ready && sel.value !== value) sel.value = value;
    });
    return el('div', 'project-select-box settings-field', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down'));
  };
  const text = (name, input, parse, invalid, after = () => {}) => {
    const edits = fieldEdits(input);
    const show = () => { edits.show(model.value(name) ?? ''); after(); };
    const commit = () => {
      if (edits.untouched()) { show(); return; }
      const value = parse(input.value);
      if (value === null) { ctx.setStatus?.(invalid(), true); show(); return; }
      edits.take();
      if (value === model.value(name)) { show(); return; }
      model.save({ [name]: value }).catch(fail);
    };
    input.addEventListener('change', (e) => { if (!ended || !e.isTrusted) commit(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); });
    input.addEventListener('blur', () => { if (!ended && document.activeElement !== input) commit(); });
    syncs.push((ready) => {
      input.disabled = !ready;
      if (!edits.edited() && document.activeElement !== input && !input.spinner?.pending?.()) show(); else after();
    });
  };

  let choosing = false;
  async function choose() {
    if (choosing || !model.ready()) return;
    choosing = true;
    try {
      const current = model.value('dir');
      const os = window.openknxFolder;
      const dir = os?.pick ? await os.pick(current) : await openFolderDialog({ api: ctx.config.api, current });
      if (!dir || ended) return;
      folderError.clear();
      if (dir === model.value('dir')) return;
      const mine = ++folderSeq;
      model.save({ dir }).catch((e) => {
        if (mine === folderSeq) refusedFolders += 1;
        if (e?.data?.field !== 'dir') fail(e); else if (mine === folderSeq) folderError.show(e);
      });
    } catch (e) { fail(e); } finally { choosing = false; }
  }
  let folderSeq = 0;
  let refusedFolders = 0;
  const folder = createInputButton({ id: id('dir'), readOnly: true, icon: 'folder-open-outline', title: t('Ordner auswählen'), onClick: choose });
  const folderError = problem('dir', folder.input);
  syncs.push((ready) => {
    folder.setDisabled(!ready);
    folder.input.value = model.value('dir') ?? '';
    folder.input.title = folder.input.value;
  });

  const password = createPasswordInput({ id: id('password') });
  const passwordError = problem('password', password.input);
  let saving = null;
  function savePassword() {
    const value = password.input.value;
    if (value === '') { passwordError.clear(); return Promise.resolve(true); }
    if (saving?.value === value) return saving.work;
    const entry = { value };
    saving = entry;
    entry.work = model.save({ password: value }).then(() => {
      if (password.input.value === value) { password.input.value = ''; passwordError.clear(); }
      return true;
    }, (e) => {
      if (e?.data?.field !== 'password') fail(e);
      else if (password.input.value === value) passwordError.show(e);
      return false;
    }).finally(() => { if (saving === entry) saving = null; });
    return entry.work;
  }
  password.input.addEventListener('blur', () => { if (!ended && document.activeElement !== password.input) savePassword(); });
  password.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') savePassword(); });
  syncs.push((ready) => {
    password.setDisabled(!ready);
    password.input.placeholder = model.saved()?.passwordSet ? t('Passwort ist gesetzt') : '';
  });

  let starting = false;
  const run = el('button', 'tool-btn', { type: 'button', 'data-action': 'backup-run' }, el('span', 'mdi mdi-content-save-outline', { 'aria-hidden': 'true' }), el('span', '', { text: t('Jetzt sichern') }));
  run.addEventListener('click', async () => {
    starting = true;
    sync();
    try {
      const before = refusedFolders;
      const saved = await savePassword();
      await model.settled();
      if (!saved || refusedFolders !== before) return;
      folderError.clear();
      passwordError.clear();
      await model.run();
    } catch (e) {
      const at = { folder: folderError, password: passwordError }[e?.data?.code];
      if (at) at.show(e); else fail(e);
    } finally {
      starting = false;
      sync();
    }
  });

  const status = el('div', 'settings-backup-status', { role: 'status', hidden: true });
  const row = (ok, text) => el('div', `settings-backup-status-row ${ok ? 'is-ok' : 'is-error'}`, {}, el('span', `mdi ${ok ? 'mdi-check-circle-outline' : 'mdi-alert-circle-outline'}`, { 'aria-hidden': 'true' }), el('span', '', { text }));
  let shownStatus = '';
  function syncStatus() {
    const { lastOk, failed } = model.status();
    const key = JSON.stringify([lastOk, failed]);
    if (key === shownStatus) return;
    shownStatus = key;
    const rows = [];
    if (failed) rows.push(row(false, failureLine(failed)));
    if (lastOk) rows.push(row(true, failed ? t('Letzte erfolgreiche Sicherung: {date}, {time} Uhr', moment(lastOk)) : t('Letzte Sicherung: {date}, {time} Uhr', moment(lastOk))));
    status.replaceChildren(...rows);
    status.hidden = !rows.length;
  }

  const time = el('input', 'project-input settings-backup-time', { type: 'text', id: id('time'), maxlength: '5', inputmode: 'numeric', spellcheck: 'false', ...NO_AUTOFILL });
  text('time', time, parseTime, () => t('Bitte eine gültige Uhrzeit eingeben.'));
  const days = numberSpinner({ id: id('keepDays'), min: KEEP_DAYS[0], max: KEEP_DAYS[1], boxClass: 'settings-number-input', attrs: NO_AUTOFILL });
  const parseDays = (v) => { const n = parseNumber(v, true); return isSettingsBackupValue('keepDays', n) ? n : null; };
  text('keepDays', days.input, parseDays, () => t('Ungültiger Wert: ganze Zahl von {min} bis {max} erwartet.', { min: KEEP_DAYS[0], max: KEEP_DAYS[1] }), days.sync);
  const weekdayField = field('weekday', t('Wochentag'), select('weekday', WEEKDAYS, { toValue: Number }));
  const timeField = field('time', t('Uhrzeit'), time);
  syncs.push(() => {
    const every = model.value('every') ?? 'day';
    weekdayField.hidden = every !== 'week';
    timeField.hidden = every === 'off';
  });

  const section = el('section', 'settings-section settings-backup', { 'data-section': 'settings-backup' },
    sectionHead('backup-restore', t('Sicherung'), run),
    el('p', 'settings-hint', { text: t('Legt die Daten aller Anwendungen regelmäßig als verschlüsselte ZIP in einem Ordner ab. Im Idealfall liegt dieser Ordner auf einem NAS oder wird mit einem externen Speicher synchronisiert.') }),
    field('dir', t('Ordner'), folder.element, { error: folderError.node }),
    el('div', 'settings-backup-grid', {},
      field('scope', t('Umfang'), select('scope', SCOPES)),
      el('div', 'settings-backup-row', {}, field('every', t('Automatisch sichern'), select('every', EVERY)), weekdayField, timeField),
      field('password', t('Passwort'), password.element, { error: passwordError.node }),
      field('keepDays', t('Aufbewahren höchstens'), el('div', 'settings-number', {}, days.element, el('span', 'settings-unit', { text: t('Tage') })))),
    el('div', 'suite-net-warning', { role: 'note' }, el('span', 'mdi mdi-alert-outline', { 'aria-hidden': 'true' }),
      el('div', '', { text: t('Das Passwort schützt die Sicherungen auf dem externen Speicher, nicht auf diesem Rechner: Hier wird es unverschlüsselt gespeichert. Deshalb ein eigenes Passwort nur für diesen Zweck wählen.') })),
    status);

  function sync() {
    if (ended) return;
    for (const fn of syncs) fn(model.ready());
    const saved = model.saved();
    const missing = !saved ? '' : !saved.dir ? t('Bitte zuerst einen Ordner für die Sicherung wählen.') : !saved.passwordSet ? t('Bitte zuerst ein Passwort für die Sicherung festlegen.') : '';
    run.disabled = !saved || missing !== '' || starting || model.status().running;
    if (missing) run.title = missing; else run.removeAttribute('title');
    syncStatus();
  }
  const off = model.on(sync);
  sync();
  model.load().catch((e) => { if (!ended) fail(e); });

  let reading = false;
  const timer = pollMs ? setInterval(async () => {
    if (reading || document.visibilityState === 'hidden') return;
    reading = true;
    try { await model.load({ background: true }); } catch { } finally { reading = false; }
  }, pollMs) : null;

  section.syncSettings = () => model.load({ background: true });
  section.destroy = () => { ended = true; clearInterval(timer); off(); model.destroy(); };
  return section;
}
