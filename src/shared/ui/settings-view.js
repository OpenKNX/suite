import { el, NO_AUTOFILL } from './dom.js';
import { t, tn, pt, uiLang, locale } from './i18n.js';
import { fmtSize } from './import-dialog.js';
import { openTelegramLogDialog } from './telegram-log-dialog.js';
import { renderConnectionsSection } from './connections-section.js';
import { renderKeyringSection } from './keyring-section.js';
import { numberSpinner, parseNumber } from './number-spinner.js';
import { renderApduMaxSection } from './apdu-max-section.js';
import { aboutRows, renderAboutSection as renderAbout } from './about-section.js';

export { aboutRows };
import { renderModelCacheSection } from './model-cache-section.js';
import { createMasterSection } from './master-section.js';
import { renderThirdPartySection } from './third-party-section.js';
import { renderSearchFoldersSection } from './search-folders-section.js';
import { createViewFrame } from './side-nav.js';
import { uiSelect, labelSelect } from './ui-select.js';
import { N_, uiLangForLang, langOfSettings } from '../core/i18n.js';
import { LANGUAGES, languageOptions } from '../core/ui-language.js';
import { BACKUP_DEFAULTS, BACKUP_LIMITS, CHECKPOINT_MINUTES, normalizeBackup } from '../core/backup.js';
import { DIAGNOSTICS_LIMITS, normalizeDiagnostics } from '../core/diagnostics-settings.js';
import { DEFAULT_IDLE_LOCK_MINUTES, IDLE_LOCK_LIMITS, idleLockMinutesOf } from '../core/idle-lock.js';
import { effectiveCharset, DEFAULT_CHARSET, CHARSET_IDS, ETS_CHARSET_IDS, isSettingCharset, charsetLabel } from '../core/charset.js';
import { currentSettings, settingsSource } from '../platform/settings.js';
import { developerModeOn, developerModeSelectable } from '../platform/developer-mode.js';
import { welcomeOn } from '../platform/welcome.js';

export { LANGUAGES };

function uiLangFor(lang) {
  return uiLangForLang(lang, navigator.languages?.length ? navigator.languages : [navigator.language].filter(Boolean));
}

const langSetting = (s) => langOfSettings(s);

export function loadSettings() {
  try { const v = currentSettings(); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function saveSettings(patch, done) {
  const source = settingsSource();
  let r;
  try { r = source.save(patch); } catch { r = false; }
  const finish = (ok) => done(!!ok, t(source.failText));
  if (r && typeof r.then === 'function') r.then(finish, () => finish(false));
  else finish(r);
}

const CHARSET_TEXTE = { 'iso-8859-15': N_('ISO 8859-15 (Latin-9, mit €)') };
const CHARSET_NAMEN = { 'iso-8859-1': 'ISO 8859-1 (Latin-1)' };
export const CHARSETS = CHARSET_IDS.map((value) => (CHARSET_TEXTE[value] ? { value, label: CHARSET_TEXTE[value] } : { value, label: CHARSET_NAMEN[value] ?? charsetLabel(value), own: true }));

export function deviceCharset(ctx, st = ctx.S) {
  const setting = loadSettings().charset;
  const project = st?.prj ? { charset: ctx.projectCharset?.(st.prj) } : null;
  return effectiveCharset(st?.model, { project, setting });
}

const frames = new WeakMap();

export function renderSettingsView(host, ctx) {
  const s = loadSettings();
  const save = (patch, msg, sel, stored) => saveSettings(patch, (ok, failText) => {
    ctx.setStatus(ok ? msg : failText, !ok);
    if (!ok) sel.value = stored();
  });
  const select = (id, options, value, onChange) => {
    const sel = uiSelect('project-input project-select', { id },
      options.map((o) => ({ value: o.value, label: o.own ? o.label : t(o.label), selected: value === o.value })));
    sel.addEventListener('change', () => onChange(sel.value, sel));
    return el('div', 'project-select-box settings-field', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down'));
  };
  const field = (id, label, control, hint, extra = null) => {
    const lab = el('label', 'project-setting-label', { for: id, text: label });
    labelSelect(lab, control.querySelector?.('.ui-sel'));
    return el('div', 'project-setting', {}, lab, control, hint ? el('p', 'settings-hint', { text: hint }) : null, extra);
  };

  const reloadBox = el('div', 'settings-reload', { hidden: true });
  const reload = el('button', 'tool-btn', { type: 'button' }, el('span', 'mdi mdi-reload'), el('span', '', { text: t('Jetzt neu laden') }));
  reload.addEventListener('click', async () => {
    let ok = false;
    try { ok = (await ctx.flushSaves?.()) !== false; } catch { ok = false; }
    if (ok) location.reload();
  });
  reloadBox.append(reload);
  const onLang = (v, sel) => {
    const pending = uiLangFor(v) !== uiLang();
    const patch = { lang: v || null };
    saveSettings(patch, (ok, failText) => {
      ctx.setStatus(ok ? (pending ? t('Gespeichert. Die Oberfläche wechselt nach dem Neuladen der Seite, Katalog und Geräte beim nächsten Öffnen.')
        : t('Gespeichert. Gilt für den Katalog und für Geräte, die ab jetzt geöffnet werden.'))
        : failText, !ok);
      if (ok) {
        reloadBox.hidden = !pending;
        ctx.refreshCatalog?.();
      } else sel.value = langSetting(loadSettings());
    });
  };

  const langSection = el('section', 'settings-section', { 'data-section': 'lang' },
      sectionHead('translate', t('Sprache')),
      field('settings-lang', t('Bevorzugte Sprache'),
        select('settings-lang', languageOptions(langSetting(s)), langSetting(s), onLang),
        t('Gilt für die Oberfläche und als bevorzugte Sprache der Produktdaten (Katalog, Parameter, Kommunikationsobjekte). Die Oberfläche gibt es auf Deutsch und Englisch, bei anderen Sprachen auf Englisch. Fehlt in einer Produktdatei die gewählte Sprache, wird ihre Grundsprache verwendet.'),
        reloadBox));
  const charsetSection = el('section', 'settings-section', { 'data-section': 'charset' },
      sectionHead('format-letter-case', t('Zeichensatz')),
      field('settings-charset', t('Zeichensatz für die Übertragung'),
        select('settings-charset', CHARSETS.filter((o) => ETS_CHARSET_IDS.includes(o.value)), isSettingCharset(s.charset) ? s.charset : DEFAULT_CHARSET,
          (v, sel) => save({ charset: v }, t('Gespeichert.'), sel, () => (isSettingCharset(loadSettings().charset) ? loadSettings().charset : DEFAULT_CHARSET))),
        ctx.config?.features?.projects
          ? t('Gilt nur für Geräte ohne Projekt und als Vorgabe für neue Projekte. Jedes Projekt hat einen eigenen Zeichensatz (Projekt-Eigenschaften), der Vorrang hat. Bestimmt die Bytes von Text-Parametern im Speicherabbild und später bei der Übertragung. Gibt die Produktdatei einen Zeichensatz vor, gilt dieser. Eingaben erfolgen in UTF-8 und werden umgesetzt.')
          : ctx.config?.features?.singleProject
            ? t('Gilt für Geräte aus dem Katalog. Ein geöffnetes Projekt hat einen eigenen Zeichensatz, der Vorrang hat. Bestimmt die Bytes von Text-Parametern im Speicherabbild und später bei der Übertragung. Gibt die Produktdatei einen Zeichensatz vor, gilt dieser. Eingaben erfolgen in UTF-8 und werden umgesetzt.')
            : t('Bestimmt die Bytes von Text-Parametern im Speicherabbild und später bei der Übertragung. Gibt die Produktdatei einen Zeichensatz vor, gilt dieser. Eingaben erfolgen in UTF-8 und werden umgesetzt.')));

  const devBox = el('input', 'form-check', { type: 'checkbox', id: 'settings-developer-mode' });
  devBox.checked = developerModeOn(ctx);
  devBox.addEventListener('change', () => saveSettings({ developerMode: devBox.checked ? true : null }, (ok, failText) => {
    ctx.setStatus(ok ? t('Gespeichert.') : failText, !ok);
    if (!ok) devBox.checked = developerModeOn(ctx);
  }));
  const developerSection = el('section', 'settings-section', { 'data-section': 'developer' },
    sectionHead('code-braces', t('Entwicklermodus')),
    el('div', 'project-setting', {},
      el('label', 'settings-check', { for: 'settings-developer-mode' }, devBox, el('span', '', { text: t('Entwicklermodus') })),
      el('p', 'settings-hint', { text: t('Blendet Werkzeuge für Entwickler ein: den Reiter „Speicher“ eines Geräts mit Export und Import des Speicherabbilds.') })));

  const welcomeBox = el('input', 'form-check', { type: 'checkbox', id: 'settings-show-welcome' });
  welcomeBox.checked = welcomeOn(ctx.config);
  welcomeBox.addEventListener('change', () => saveSettings({ showWelcome: welcomeBox.checked ? null : false }, (ok, failText) => {
    ctx.setStatus(ok ? t('Gespeichert.') : failText, !ok);
    if (!ok) welcomeBox.checked = welcomeOn(ctx.config);
  }));
  const welcomeSection = el('section', 'settings-section', { 'data-section': 'welcome' },
    sectionHead('information-outline', t('Willkommenshinweis')),
    el('div', 'project-setting', {},
      el('label', 'settings-check', { for: 'settings-show-welcome' }, welcomeBox, el('span', '', { text: t('Willkommenshinweis beim Start anzeigen') })),
      el('p', 'settings-hint', { text: t('Zeigt beim Start des Editors den Hinweis „Willkommen beim OpenKNX Editor“.') })));

  const areas = [
    { id: 'general', icon: 'cog-outline', title: t('Allgemein'),
      build: () => [langSection, charsetSection, ...(developerModeSelectable(ctx) ? [developerSection] : []), ...(ctx.config?.features?.welcome ? [welcomeSection] : []), ...(ctx.config?.features?.projects ? [renderIdleLockSection(ctx)] : []), ...(ctx.config?.features?.projects && ctx.config.api?.modelCache ? [renderModelCacheSection(ctx, { sectionHead })] : []), ...(ctx.config?.features?.projects && ctx.config?.api?.master ? [masterCard()] : []), ...((ctx.config?.features?.projects || ctx.config?.features?.about) && ctx.config.api?.about ? [renderAbout(ctx, { sectionHead })] : [])] },
    ctx.config?.features?.diagnostics && ctx.config.api?.diagnostics?.connections
      ? { id: 'connections', icon: 'ethernet-cable', title: t('Verbindungen'), build: () => [renderConnectionsSection(ctx, { sectionHead }), ...(ctx.config.api?.keyring ? [renderKeyringSection(ctx, { sectionHead })] : []), ...(ctx.config.api?.apduMax ? [renderApduMaxSection(ctx, { sectionHead })] : [])] } : null,
    ctx.config?.features?.projects && ctx.config.api?.searchFolders
      ? { id: 'search-folders', icon: 'folder-search-outline', title: t('Suchordner'), build: () => [renderSearchFoldersSection(ctx, { sectionHead })] } : null,
    ctx.config?.features?.onlineCatalog && ctx.config.api?.productSearch
      ? { id: 'third-party', icon: 'puzzle-outline', title: t('Drittanbieter-Werkzeuge'), build: () => [renderThirdPartySection(ctx, { sectionHead, saveSettings, loadSettings })] } : null,
    ctx.config?.features?.diagnostics
      ? { id: 'programming', icon: 'chip', title: t('Programmierung'), build: () => [renderProgrammingSection(ctx, { sectionHead })] } : null,
    ctx.config?.features?.diagnostics
      ? { id: 'diagnostics', icon: 'stethoscope', title: t('Diagnose'), build: () => [renderDiagnosticsSection(ctx), ...(ctx.config.api?.diagnostics?.telegramLog ? [renderTelegramLogSection(ctx)] : [])] } : null,
    ctx.config?.features?.projects && ctx.config.api?.backups
      ? { id: 'backup', icon: 'backup-restore', title: t('Sicherung'), build: () => renderBackupSections(ctx) } : null,
    ctx.config?.features?.wipeData && ctx.config.api?.storage
      ? { id: 'storage', icon: 'database-outline', title: pt('Einstellungen', 'Speicher'), build: () => [renderStorageSection(ctx)] } : null,
  ].filter(Boolean);
  if (!areas.some((x) => x.id === ctx.settingsArea)) ctx.settingsArea = areas[0].id;

  const content = el('div', 'settings-sections', {});
  let master = null;
  const masterCard = () => {
    master = createMasterSection({ api: ctx.config.api.master, sectionHead, showError: (text) => ctx.setStatus?.(text, true) });
    return master.element;
  };
  const show = (id) => {
    master?.destroy();
    master = null;
    ctx.settingsArea = id;
    content.dataset.area = id;
    content.replaceChildren(...areas.find((x) => x.id === id).build());
    const cur = areas.find((x) => x.id === id);
    frame.toolbar.replaceChildren(el('button', 'active', { role: 'tab', type: 'button', tabindex: '-1', 'aria-selected': 'true', title: cur.title }, el('span', `mdi mdi-${cur.icon}`), el('span', '', { text: cur.title }), el('span', 'tab-badge')));
    ctx.settingsAreaTitle = () => areas.find((x) => x.id === id).title;
    ctx.renderSettingsContext?.();
  };
  const frame = createViewFrame({ icon: 'cog-outline', title: t('Einstellungen'), items: areas, selected: ctx.settingsArea,
    onSelect: (id) => { show(id); ctx.navigateArea?.('settings', id); }, cls: 'settings-frame' });
  frame.toolbar.classList.add('split-tabs');
  frame.toolbar.setAttribute('role', 'tablist');
  frame.main.append(el('div', 'settings-page', {}, content));
  frames.get(host)?.destroy();
  frames.set(host, { destroy() { master?.destroy(); master = null; frame.destroy(); } });
  host.replaceChildren(frame.element);
  show(ctx.settingsArea);
}

function sectionHead(icon, title, action = null) {
  return el('header', 'settings-section-head', {},
    el('span', `settings-section-icon mdi mdi-${icon}`, { 'aria-hidden': 'true' }),
    el('h3', 'settings-section-title', { text: title }),
    action);
}

function wireNumberField(ctx, spin, { min, max, stored, patchOf }) {
  const input = spin.input;
  let pending = null;
  let seq = 0;
  const commit = () => {
    const n = parseNumber(input.value, true);
    if (n === null || n < min || n > max) {
      ctx.setStatus(t('Ungültiger Wert: ganze Zahl von {min} bis {max} erwartet.', { min, max }), true);
      input.value = String(pending ?? stored());
      return;
    }
    if (n === (pending ?? stored())) return;
    pending = n;
    const mine = ++seq;
    saveSettings(patchOf(n), (ok, failText) => {
      if (mine !== seq) return;
      pending = null;
      ctx.setStatus(ok ? t('Gespeichert.') : failText, !ok);
      input.value = String(stored());
    });
  };
  input.addEventListener('change', commit);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); });
}

function renderBackupSections(ctx) {
  const stored = () => normalizeBackup(loadSettings().backup);
  const intervalText = (n) => (n === 0 ? t('Aus') : n % 60 === 0 && n >= 60 ? tn(n / 60, '1 Stunde', '{n} Stunden') : tn(n, '1 Minute', '{n} Minuten'));
  const save = (patch, msg, restore) => saveSettings(patch, (ok, failText) => {
    ctx.setStatus(ok ? msg : failText, !ok);
    if (!ok) restore();
  });
  const field = (id, label, control, hint) => {
    const lab = el('label', 'project-setting-label', { for: id, text: label });
    labelSelect(lab, control.querySelector?.('.ui-sel'));
    return el('div', 'project-setting', {}, lab, control, hint ? el('p', 'settings-hint', { text: hint }) : null);
  };

  const sel = uiSelect('project-input project-select', { id: 'settings-backup-checkpoint' },
    CHECKPOINT_MINUTES.map((n) => ({ value: String(n), label: intervalText(n), selected: stored().checkpoint === n })));
  sel.addEventListener('change', () => save({ backup: { checkpoint: Number(sel.value) } }, t('Gespeichert.'), () => { sel.value = String(stored().checkpoint); }));
  const intervalBox = el('div', 'project-select-box settings-field', {}, sel, el('span', 'project-select-chevron mdi mdi-chevron-down'));

  const numbers = {};
  const number = (key, label, unit) => {
    const [min, max] = BACKUP_LIMITS[key];
    const spin = numberSpinner({ id: `settings-backup-${key}`, min, max, value: String(stored()[key]), boxClass: 'settings-number-input', attrs: NO_AUTOFILL });
    numbers[key] = spin.input;
    wireNumberField(ctx, spin, { min, max, stored: () => stored()[key], patchOf: (n) => ({ backup: { [key]: n } }) });
    return field(`settings-backup-${key}`, label, el('div', 'settings-number', {}, spin.element, el('span', 'settings-unit', { text: unit })));
  };

  const resetBtn = (action, patch, apply) => {
    const btn = el('button', 'tool-btn', { type: 'button', 'data-action': action }, el('span', 'mdi mdi-restore'), el('span', '', { text: t('Auf Standardwerte zurücksetzen') }));
    btn.addEventListener('click', () => saveSettings({ backup: patch }, (ok, failText) => {
      ctx.setStatus(ok ? t('Standardwerte der Sicherung gelten wieder.') : failText, !ok);
      if (ok) apply();
    }));
    return btn;
  };
  const resetCheckpoints = resetBtn('backup-defaults', { checkpoint: BACKUP_DEFAULTS.checkpoint }, () => { sel.value = String(stored().checkpoint); });
  const resetBackups = resetBtn('backup-days-defaults', { keepDays: BACKUP_DEFAULTS.keepDays, keepWeeks: BACKUP_DEFAULTS.keepWeeks }, () => { for (const [k, input] of Object.entries(numbers)) input.value = String(stored()[k]); });

  const checkpoints = el('section', 'settings-section settings-backup', { 'data-section': 'backup-checkpoints' },
    sectionHead('history', t('Checkpoints'), resetCheckpoints),
    field('settings-backup-checkpoint', t('Checkpoint-Takt'), intervalBox,
      t('Bei Änderungen entsteht höchstens in diesem Abstand ein Checkpoint, solange das Projekt geöffnet ist. Unabhängig davon entsteht immer ein Checkpoint vor kritischen Änderungen (Löschen, Applikationswechsel, Wechsel der Gruppenadressansicht, Import in den Projektkatalog, Passwort, Zurücksetzen). Checkpoints speichern nur die geänderten Dateien und bleiben 24 Stunden.')));
  const backups = el('section', 'settings-section settings-backup', { 'data-section': 'backup' },
    sectionHead('content-save-outline', t('Sicherungen'), resetBackups),
    number('keepDays', t('Tägliche Sicherung: je Tag eine für'), t('Tage')),
    number('keepWeeks', t('Danach je Woche eine für'), t('Wochen')),
    el('p', 'settings-hint', { text: t('Einmal täglich entsteht eine Sicherung des ganzen Projekts, wenn es sich seit der jüngsten Sicherung geändert hat. Ältere automatische Sicherungen werden entfernt, die jüngste bleibt immer. 0 schaltet die jeweilige Regel ab. Manuelle Sicherungen werden nie automatisch gelöscht.') }));
  return [checkpoints, backups];
}

function renderIdleLockSection(ctx) {
  const [min, max] = IDLE_LOCK_LIMITS;
  const stored = () => idleLockMinutesOf(loadSettings());
  const spin = numberSpinner({ id: 'settings-idle-lock', min, max, value: String(stored()), boxClass: 'settings-number-input', attrs: NO_AUTOFILL });
  wireNumberField(ctx, spin, { min, max, stored, patchOf: (n) => ({ idleLockMinutes: n === DEFAULT_IDLE_LOCK_MINUTES ? null : n }) });
  return el('section', 'settings-section settings-idle-lock', { 'data-section': 'idle-lock' },
    sectionHead('lock-outline', t('Verschlüsselte Projekte')),
    el('div', 'project-setting', {},
      el('label', 'project-setting-label', { for: 'settings-idle-lock', text: t('Bei Inaktivität sperren nach (Minuten)') }),
      el('div', 'settings-number', {}, spin.element),
      el('p', 'settings-hint', { text: t('Ein geöffnetes verschlüsseltes Projekt wird gesperrt, wenn so viele Minuten lang nichts bedient wurde; zum Weiterarbeiten fragt der Editor wieder nach dem Passwort. Standard 15 Minuten, 0 = nie sperren. Unverschlüsselte Projekte werden nie gesperrt; solange ein Programmier- oder Online-Auftrag läuft, wird auch kein verschlüsseltes gesperrt.') })));
}

function renderDiagnosticsSection(ctx) {
  const stored = () => normalizeDiagnostics(loadSettings().diagnostics);
  const [min, max] = DIAGNOSTICS_LIMITS.maxTelegrams;
  const spin = numberSpinner({ id: 'settings-diag-maxTelegrams', min, max, value: String(stored().maxTelegrams), boxClass: 'settings-number-input', attrs: NO_AUTOFILL });
  const input = spin.input;
  wireNumberField(ctx, spin, { min, max, stored: () => stored().maxTelegrams, patchOf: (n) => ({ diagnostics: { maxTelegrams: n } }) });

  const reset = el('button', 'tool-btn', { type: 'button', 'data-action': 'diagnostics-defaults' }, el('span', 'mdi mdi-restore'), el('span', '', { text: t('Auf Standardwert zurücksetzen') }));
  reset.addEventListener('click', () => saveSettings({ diagnostics: null }, (ok, failText) => {
    ctx.setStatus(ok ? t('Standardwert der Diagnose gilt wieder.') : failText, !ok);
    if (ok) input.value = String(stored().maxTelegrams);
  }));

  return el('section', 'settings-section settings-diagnostics', { 'data-section': 'diagnostics' },
    sectionHead('stethoscope', t('Telegrammpuffer'), reset),
    el('div', 'project-setting', {},
      el('label', 'project-setting-label', { for: 'settings-diag-maxTelegrams', text: t('Höchstzahl Telegramme je Monitor') }),
      el('div', 'settings-number', {}, spin.element),
      el('p', 'settings-hint', { text: t('Gruppen- und Busmonitor halten ihre Telegramme in einem Ringpuffer: ist er voll, fallen die ältesten heraus. Die Zahl gilt für jeden Monitor, im Server und in der Anzeige, und wirkt sofort; beim Verkleinern bleiben die neuesten. 100.000 Telegramme belegen im Server rund 5 MiB, in der Anzeige (Browser) rund 25 MiB, im Busmonitor rund 45 MiB.') })));
}

function renderProgrammingSection(ctx, { sectionHead }) {
  const stored = () => loadSettings().tablesAllDevices === true;
  const box = el('input', 'project-check', { id: 'settings-tables-all-devices', type: 'checkbox', ...NO_AUTOFILL });
  box.checked = stored();
  box.addEventListener('change', () => {
    const on = box.checked;
    saveSettings({ tablesAllDevices: on ? true : null }, (ok, failText) => {
      if (ctx.setStatus) ctx.setStatus(ok ? (on ? t('Adress- und Assoziationstabelle werden bei allen Geräten optimiert geschrieben.') : t('Adress- und Assoziationstabelle werden nur bei OpenKNX-Geräten optimiert geschrieben.')) : failText, !ok);
      if (!ok) box.checked = stored();
    });
  });
  return el('section', 'settings-section settings-programming', { 'data-section': 'programming' },
    sectionHead('chip', t('Programmierung')),
    el('div', 'project-setting is-check', {},
      el('label', 'project-check-row', { for: 'settings-tables-all-devices' }, box, el('span', '', { text: t('Adress- und Assoziationstabelle bei allen Geräten optimiert schreiben') })),
      el('p', 'settings-hint', { text: t('Beim Teilladen lässt der Editor die Adress- und Assoziationstabelle aus, wenn sie unverändert ist, oder schreibt nur die Änderungen – sofern die Ladeprozedur des Geräts es erlaubt, sonst ganz. Ohne das Häkchen gilt das nur für OpenKNX-Geräte. Nicht jedes Gerät ist dafür geprüft; die Bedingungen der Ladeprozedur gelten weiter.') })));
}

function renderTelegramLogSection(ctx) {
  const api = () => ctx.config.api.diagnostics.telegramLog;
  const stored = () => loadSettings().telegramLog === true;
  const box = el('input', 'project-check', { id: 'settings-diag-telegramLog', type: 'checkbox', ...NO_AUTOFILL });
  box.checked = stored();
  const fileBtn = el('button', 'btn', { type: 'button', 'data-action': 'telegram-log-download', disabled: true },
    el('span', 'mdi mdi-download'), el('span', '', { text: t('Herunterladen …') }));

  async function load() {
    try { fileBtn.disabled = !(await api().status())?.exists; } catch { fileBtn.disabled = true; }
  }

  box.addEventListener('change', () => {
    const on = box.checked;
    saveSettings({ telegramLog: on }, (ok, failText) => {
      ctx.setStatus(ok ? (on ? t('Die Telegramme der Werkzeug-Verbindung werden in telegram.log geschrieben.') : t('Das Telegramm-Protokoll ist ausgeschaltet.')) : failText, !ok);
      if (!ok) box.checked = stored();
      else load();
    });
  });
  fileBtn.addEventListener('click', () => { openTelegramLogDialog(document.body, { api: api(), setStatus: ctx.setStatus }); });
  load();

  return el('section', 'settings-section settings-telegram-log', { 'data-section': 'telegram-log' },
    sectionHead('text-box-search-outline', t('Telegramm-Protokoll')),
    el('div', 'project-setting is-check', {},
      el('label', 'project-check-row', { for: 'settings-diag-telegramLog' }, box, el('span', '', { text: t('Telegramme in telegram.log schreiben') })),
      el('p', 'settings-hint', { text: t('Für die Fehlersuche: schreibt jedes Telegramm, das der Editor beim Programmieren, Lesen und beim Linien-Scan sendet und empfängt, mit Beginn und Ende jeder Aktion in telegram.log. Gruppen- und Busmonitor schreiben nicht hinein. Der Schalter wirkt sofort.') })),
    el('div', 'project-setting', {}, el('div', '', {}, fileBtn)));
}

export function fmtStorage(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '–';
  return fmtSize(bytes);
}

export async function pageMemory(win = globalThis) {
  const perf = win.performance;
  if (win.crossOriginIsolated && typeof perf?.measureUserAgentSpecificMemory === 'function') {
    try {
      const r = await perf.measureUserAgentSpecificMemory();
      if (Number.isFinite(r?.bytes)) return { bytes: r.bytes, kind: 'measure' };
    } catch { }
  }
  const used = perf?.memory?.usedJSHeapSize;
  return Number.isFinite(used) ? { bytes: used, kind: 'heap' } : null;
}

export function openProjectRows(info, list) {
  if (Array.isArray(info?.projects)) return info.projects;
  return Array.isArray(list) ? list.map((p) => ({ id: p.id, name: p.name })) : [];
}

function renderStorageSection(ctx) {
  const api = ctx.config.api;
  const row = (label, value, key) => el('div', 'project-setting-row', { 'data-key': key },
    el('span', 'project-setting-label', { text: label }), el('span', 'project-setting-value', { text: value }));
  const grid = (kind = 'stats') => el('div', `settings-values settings-${kind}`);
  const group = (key, title, ...children) => el('div', 'settings-group', { 'data-group': key },
    el('h4', 'settings-group-title', { text: title }), ...children);
  const pending = () => t('wird ermittelt …');

  const catalogGrid = grid();
  const catalogHint = el('p', 'settings-hint', { text: t('Die Belegung laut Browser umfasst alles, was diese Seite im Browser abgelegt hat, und ist eine Näherung des Browsers.') });
  const projectsStats = grid();
  const memoryGrid = grid();
  const memoryHint = el('p', 'settings-hint', { hidden: true });
  const memoryGroup = group('memory', t('Arbeitsspeicher der Seite'), memoryGrid, memoryHint);
  memoryGroup.hidden = true;
  const button = el('button', 'tool-btn settings-refresh', { type: 'button' }, el('span', 'mdi mdi-refresh'), el('span', '', { text: pt('Einstellungen', 'Aktualisieren') }));

  let req = 0;
  async function refresh() {
    const my = ++req;
    button.disabled = true;
    catalogGrid.replaceChildren(row(t('Belegung laut Browser'), pending(), 'usage'), row(t('Produkte'), pending(), 'products'),
      row(t('knxprod-Dateien'), pending(), 'files'), row(t('Applikationen'), pending(), 'apps'));
    projectsStats.replaceChildren(row(t('Belegt (Schätzung)'), pending(), 'projects-memory'), row(t('Projekte'), pending(), 'projects-count'));
    const [catalog, info, list, memory] = await Promise.allSettled([
      api.catalog.list(),
      api.storage.info(),
      ctx.config.features?.singleProject && api.projects?.list ? api.projects.list() : null,
      pageMemory(),
    ]);
    if (my !== req) return;
    button.disabled = false;
    const entries = catalog.status === 'fulfilled' && Array.isArray(catalog.value) ? catalog.value : null;
    const s = info.status === 'fulfilled' ? info.value : null;
    const unknown = t('nicht verfügbar');
    const count = (f) => (entries ? entries.reduce((n, p) => n + f(p), 0).toLocaleString(locale()) : unknown);
    const rows = [
      row(t('Belegung laut Browser'), s?.usage != null ? fmtStorage(s.usage) : unknown, 'usage'),
      row(t('Produkte'), count((p) => p.items?.length || 1), 'products'),
      row(t('knxprod-Dateien'), entries ? fmtStorage(entries.reduce((n, p) => n + (p.size ?? 0), 0)) : unknown, 'files'),
      row(t('Applikationen'), count((p) => p.apps?.length ?? 0), 'apps'),
    ];
    if (s?.indexedDB != null) rows.push(row(t('davon IndexedDB'), fmtStorage(s.indexedDB), 'indexeddb'));
    catalogGrid.replaceChildren(...rows);

    const projects = openProjectRows(s, list.status === 'fulfilled' ? list.value : null);
    const est = projects.length ? (projects.every((p) => p.estimate != null) ? projects.reduce((n, p) => n + p.estimate, 0) : null) : 0;
    projectsStats.replaceChildren(row(t('Belegt (Schätzung)'), est != null ? fmtStorage(est) : unknown, 'projects-memory'),
      row(t('Projekte'), projects.length.toLocaleString(locale()), 'projects-count'));

    const mem = memory.status === 'fulfilled' ? memory.value : null;
    memoryGroup.hidden = !mem;
    if (mem) {
      memoryGrid.replaceChildren(row(t('Belegt'), fmtStorage(mem.bytes), 'memory'));
      memoryHint.hidden = mem.kind !== 'heap';
      memoryHint.textContent = mem.kind === 'heap' ? t('Wert von Chrome: nur Hauptseite, ohne Worker.') : '';
    }
  }
  button.addEventListener('click', () => { refresh(); });
  refresh();

  return el('section', 'settings-section settings-storage', { 'data-section': 'storage' },
    sectionHead('database-outline', pt('Einstellungen', 'Speicher'), button),
    el('div', 'settings-groups', {},
    group('catalog', t('Katalog im Browser'), catalogGrid, catalogHint),
    group('projects', t('Geöffnete Projekte'), projectsStats,
      el('p', 'settings-hint', { text: t('Projekte liegen nur im Arbeitsspeicher; Schließen des Reiters oder Neuladen der Seite gibt ihn frei. Datei und gelesene Applikationen ergeben eine Schätzung des belegten Speichers.') })),
    memoryGroup));
}
