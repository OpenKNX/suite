import { ApiError } from '../platform/api-client.js';
import { askForm } from './form-dialog.js';
import { createImportDialog, fmtSize } from './import-dialog.js';
import { createSnapshotDialog } from './snapshot-dialog.js';
import { createDeviceRestoreDialog, restoreReportBlocks } from './device-restore-dialog.js';
import { saveBlob } from './save-blob.js';
import { t, tn, pt, locale } from './i18n.js';
import { N_ } from '../core/i18n.js';
import { deviceName } from '../core/device-label.js';
import { addressOwner } from '../core/topology.js';

const REASONS = {
  timer: N_('Nach Änderungen'),
  assistant: N_('Vor Änderungen des Assistenten'),
  removeDevice: N_('Vor dem Löschen eines Geräts'),
  adoptDevice: N_('Vor der Übernahme von Geräten aus der Rekonstruktion'),
  reconstructDevice: N_('Vor dem Übernehmen der Programmierung aus dem Gerät'),
  changeApplication: N_('Vor dem Applikationswechsel'),
  removeArea: N_('Vor dem Löschen eines Bereichs'),
  removeLine: N_('Vor dem Löschen einer Linie'),
  removeSegment: N_('Vor dem Löschen eines Segments'),
  removeSpace: N_('Vor dem Löschen eines Orts'),
  removeGroupAddress: N_('Vor dem Löschen einer Gruppe oder Gruppenadresse'),
  groupStyle: N_('Vor dem Wechsel der Gruppenadressansicht'),
  importGroupAddresses: N_('Vor dem Import von Gruppenadressen'),
  removeFunction: N_('Vor dem Löschen einer Funktion'),
  removeTrade: N_('Vor dem Löschen eines Gewerks'),
  removeCatalogEntry: N_('Vor dem Entfernen aus dem Projektkatalog'),
  importCatalog: N_('Vor dem Import in den Projektkatalog'),
  repairProducts: N_('Vor der Reparatur der Produktdaten'),
  convertProducts: N_('Vor der Umstellung der Produktdaten'),
  damagedProducts: N_('Vor dem Ersetzen (Produktdaten unvollständig)'),
  removeAttachment: N_('Vor dem Entfernen eines Anhangs'),
  replaceAttachment: N_('Vor dem Überschreiben eines Anhangs'),
  password: N_('Vor der Änderung des Passworts'),
  restore: N_('Vor dem Zurücksetzen'),
  importOverwrite: N_('Vor dem Überschreiben durch Import'),
  upgradeEts: N_('Vor dem Anheben auf ETS6'),
  upgradeSchema: N_('Vor dem Anheben des Schemas'),
  restoreDevice: N_('Vor dem Zurückholen eines Geräts'),
};
export const reasonText = (reason) => (REASONS[reason] ? t(REASONS[reason]) : t('Checkpoint'));

const fmtWhen = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString(locale(), { dateStyle: 'medium' })} ${d.toLocaleTimeString(locale(), { timeStyle: 'medium' })}`;
};

const checkpointSize = (c) => {
  if (typeof c.added !== 'number') return fmtSize(c.size);
  const title = typeof c.files === 'number'
    ? tn(c.files, 'Stand: {size} in 1 Datei', 'Stand: {size} in {n} Dateien', { size: fmtSize(c.size), n: c.files.toLocaleString(locale()) })
    : t('Stand: {size}', { size: fmtSize(c.size) });
  return { text: `+${fmtSize(c.added)}`, title };
};
export const checkpointsFoot = (data = {}) => (data.checkpoints?.length && typeof data.checkpointsUsed === 'number'
  ? t('Checkpoints belegen zusammen {size}.', { size: fmtSize(data.checkpointsUsed) }) : '');

export function snapshotRows({ checkpoints = [], backups = [] } = {}) {
  const lock = (x) => (x.encrypted ? { icon: 'lock-outline', title: t('Verschlüsselt mit dem Projektpasswort') } : {});
  const rows = [
    ...checkpoints.map((c) => ({ ...c, id: `checkpoint:${c.id}`, ref: c, kind: 'checkpoint', icon: 'history',
      cells: { kind: { text: t('Checkpoint'), icon: 'history' }, name: { text: reasonText(c.reason), ...lock(c) }, created: fmtWhen(c.created), size: checkpointSize(c) } })),
    ...backups.map((a) => ({ ...a, id: `backup:${a.id}`, ref: a, kind: 'backup', icon: 'content-save-outline',
      title: a.file,
      cells: { kind: a.auto ? { text: t('Automatisch'), icon: 'calendar-clock-outline' } : { text: t('Manuell'), icon: 'content-save-outline' },
        name: { text: a.text ?? (a.auto ? t('Automatische Sicherung') : a.file), title: a.file, ...lock(a), ...(a.notes?.length && { warn: `${t('Hinweise zu dieser Sicherung:')}\n${a.notes.map((n) => `• ${n.message ?? n.code}`).join('\n')}` }) }, created: fmtWhen(a.created), size: fmtSize(a.size) } })),
  ];
  return rows.sort((a, b) => String(b.created).localeCompare(String(a.created)));
}

const MISSING_SHOWN = 3;
export function incompleteNote({ reason, missing = [] } = {}) {
  if (reason !== 'damagedProducts' && !missing.length) return '';
  const head = t('Die Produktdaten dieses Stands sind unvollständig.');
  if (!missing.length) return head;
  const files = missing.slice(0, MISSING_SHOWN).join(', ');
  const rest = missing.length - MISSING_SHOWN;
  return `${head} ${rest > 0 ? tn(rest, 'Es fehlen: {files} und 1 weitere Datei.', 'Es fehlen: {files} und {n} weitere Dateien.', { files, n: rest.toLocaleString(locale()) }) : t('Es fehlen: {files}.', { files })}`;
}

function stepProgress(dlg, stepList) {
  const rowOf = (id, s = {}, done) => {
    const text = id === 'files' && s.total > 0
      ? tn(s.total, '{fertig} von 1 Datei', '{fertig} von {gesamt} Dateien', { fertig: (done ? s.total : s.done ?? 0).toLocaleString(locale()), gesamt: s.total.toLocaleString(locale()) })
      : undefined;
    if (done) return { state: 'ok', ...(text && { text }) };
    return { state: 'running', ...(text && { progress: Math.min(1, (s.done ?? 0) / s.total), text }) };
  };
  let current = 'check';
  let lastSteps = {};
  return {
    show(snap) {
      lastSteps = snap.steps ?? lastSteps;
      const at = stepList.findIndex((x) => x.id === (snap.step ?? 'check'));
      if (at < 0) return;
      current = stepList[at].id;
      const upTo = snap.state === 'done' ? at + 1 : at;
      stepList.forEach((x, i) => dlg.set(x.id, i < upTo ? rowOf(x.id, snap.steps?.[x.id], true) : i === at ? rowOf(x.id, snap.steps?.[x.id], false) : { state: 'waiting' }));
      dlg.update({ cancellable: snap.cancellable !== false });
    },
    current: () => current,
    complete() { for (const x of stepList) dlg.set(x.id, rowOf(x.id, lastSteps[x.id], true)); },
  };
}

export function createProjectSnapshots({ api, setStatus, ask, beforeRestore, afterRestore, onChanged, readOnly }) {
  let running = false;
  const errorText = (e) => (e instanceof ApiError ? e.message : String(e?.message ?? e));
  const NO_YES = () => [{ label: t('Ja'), value: true }, { label: t('Nein'), value: false, primary: true }];

  async function createManual(prj) {
    const v = await askForm({
      title: t('Sicherung für Projekt „{name}“ erstellen', { name: prj.name }), icon: 'content-save-outline', okLabel: t('Erstellen'),
      fields: [{ key: 'text', label: t('Text'), value: t('Manuelle Sicherung') }],
      note: t('Die Sicherung ist eine normale .knxproj-Datei mit dem vollständigen Stand des Projekts und lässt sich direkt wieder importieren. Manuelle Sicherungen werden nie automatisch gelöscht – automatische (täglich) und Checkpoints räumen sich selbst auf. Ein verschlüsseltes Projekt wird mit dem Projektpasswort verschlüsselt gesichert.'),
    });
    if (!v) return null;
    try {
      setStatus(t('Sicherung wird erstellt …'));
      const a = await api.projects.createBackup(prj.id, { text: v.text });
      setStatus(t('Sicherung für „{name}“ erstellt.', { name: prj.name }));
      onChanged?.();
      return a;
    } catch (e) {
      setStatus(t('Erstellen der Sicherung für „{name}“ fehlgeschlagen: {error}', { name: prj.name, error: errorText(e) }), e);
      return null;
    }
  }

  async function restore(prj, row) {
    const what = t('Sicherung vom {date}', { date: fmtWhen(row.created) });
    const note = incompleteNote(row.ref);
    if (!(await ask(`${t('Projekt „{name}“ auf den Stand von {what} zurücksetzen?', { name: prj.name, what })}\n\n${note && `${note}\n\n`}${t('Alle Änderungen seit diesem Stand gehen verloren. Vorher wird automatisch ein Checkpoint des jetzigen Stands angelegt.')}`,
      { title: t('Projekt zurücksetzen'), kind: 'danger', icon: 'alert-outline', buttons: NO_YES() }))) return false;
    const stepList = row.kind === 'backup' ? [
      { id: 'check', label: t('Projekt prüfen') },
      { id: 'files', label: t('Sicherung einlesen') },
      { id: 'checkpoint', label: t('Checkpoint anlegen') },
      { id: 'finish', label: t('Abschließen') },
    ] : [
      { id: 'check', label: t('Projekt prüfen') },
      { id: 'checkpoint', label: t('Checkpoint anlegen') },
      { id: 'files', label: t('Dateien zurücksetzen') },
      { id: 'finish', label: t('Abschließen') },
    ];
    const ctrl = new AbortController();
    const title = t('Projekt „{name}“ zurücksetzen', { name: prj.name });
    const dlg = createImportDialog(document.body, { title, file: { name: what }, steps: stepList, cancelNote: t('Wird abgebrochen …'), onCancel: () => ctrl.abort(), onClose: () => ctrl.abort() });
    const progress = stepProgress(dlg, stepList);
    dlg.set('check', { state: 'running' });
    try {
      await beforeRestore?.(prj.id);
      await api.projects.restoreSnapshot(prj.id, row.kind, row.ref.id, { onProgress: progress.show, signal: ctrl.signal });
    } catch (e) {
      const code = e instanceof ApiError ? e.data?.code : null;
      const current = e instanceof ApiError && stepList.some((x) => x.id === e.data?.step) ? e.data.step : progress.current();
      if (code === 'cancelled' || dlg.cancelled) {
        dlg.set(current, { state: 'cancelled' });
        dlg.finish(t('Abgebrochen – das Projekt wurde nicht zurückgesetzt.'));
        setStatus(t('Zurücksetzen von „{name}“ abgebrochen.', { name: prj.name }));
        await dlg.result;
        await afterRestore?.(prj.id, { restored: false });
        return false;
      }
      dlg.set(current, { state: 'error', text: errorText(e) });
      dlg.finish(e instanceof ApiError && e.data?.committed === true ? t('Der Vorgang wird beim nächsten Öffnen des Projekts abgeschlossen.') : t('Das Projekt wurde nicht zurückgesetzt.'));
      setStatus(t('Zurücksetzen von „{name}“ fehlgeschlagen: {error}', { name: prj.name, error: errorText(e) }), e);
      await dlg.result;
      await afterRestore?.(prj.id, { restored: true });
      return false;
    }
    dlg.update({ cancellable: false });
    progress.complete();
    dlg.finish(t('Das Projekt wurde zurückgesetzt.'));
    setStatus(t('Projekt „{name}“ auf den Stand von {what} zurückgesetzt.', { name: prj.name, what }));
    await dlg.result;
    await afterRestore?.(prj.id, { restored: true });
    return true;
  }

  async function openSource(prj, row, what, onShow) {
    const stepList = [
      { id: 'check', label: t('Projekt prüfen') },
      { id: 'files', label: t('Sicherungsstand lesen') },
    ];
    const ctrl = new AbortController();
    onShow?.();
    const dlg = createImportDialog(document.body, { title: t('Sicherungsstand öffnen'), size: 'm', file: { name: what }, steps: stepList, cancelNote: t('Wird abgebrochen …'), onCancel: () => ctrl.abort(), onClose: () => ctrl.abort() });
    const progress = stepProgress(dlg, stepList);
    const show = (snap) => progress.show(snap.step === 'finish' ? { ...snap, step: 'files', state: 'running' } : snap);
    dlg.set('check', { state: 'running' });
    let out = null;
    try {
      out = await api.projects.openSource(prj.id, row.kind, row.ref.id, { onProgress: show, signal: ctrl.signal });
      show({ step: 'finish' });
      const aborted = new Promise((_, reject) => {
        if (ctrl.signal.aborted) reject(new Error('cancelled'));
        else ctrl.signal.addEventListener('abort', () => reject(new Error('cancelled')));
      });
      const project = await Promise.race([aborted, api.projects.get(prj.id)]);
      dlg.update({ cancellable: false });
      progress.complete();
      return { ...out, project, close: () => dlg.destroy() };
    } catch (e) {
      if (out) api.projects.closeSource(prj.id, out.source)?.catch(() => { });
      const failedAt = e instanceof ApiError ? (e.data?.step === 'finish' ? 'files' : e.data?.step) : null;
      const step = stepList.some((x) => x.id === failedAt) ? failedAt : progress.current();
      if (e?.data?.code === 'cancelled' || dlg.cancelled) {
        dlg.set(step, { state: 'cancelled' });
        dlg.finish(t('Abgebrochen – der Sicherungsstand wurde nicht geöffnet.'));
      } else {
        dlg.set(step, { state: 'error', text: errorText(e) });
        dlg.finish(t('Der Sicherungsstand wurde nicht geöffnet.'));
        setStatus(t('Zurückholen eines Geräts fehlgeschlagen: {error}', { error: errorText(e) }));
      }
      await dlg.result;
      return null;
    }
  }

  async function restoreDevice(prj, row, onShow) {
    const date = fmtWhen(row.created);
    const what = row.kind === 'backup' ? t('Sicherung vom {date}', { date }) : t('Checkpoint vom {date}', { date });
    const opened = await openSource(prj, row, what, onShow);
    if (!opened) return false;
    const { source, devices, project, close } = opened;
    let touched = false;
    let reloadError = null;
    let out = null;
    let style;
    let cleaned = null;
    const cleanup = () => (cleaned ??= (async () => {
      api.projects.closeSource(prj.id, source)?.catch(() => { });
      if (touched) {
        try { await afterRestore?.(prj.id, { restored: false }); }
        catch (e) { reloadError = e; }
      }
    })());
    try {
      style = project.groupAddresses?.style;
      const dlg = createDeviceRestoreDialog(document.body, {
        title: t('Gerät zurückholen – {what}', { what }), devices, topology: project.topology, projectDevices: project.devices ?? [], after: cleanup,
        taken: (address) => { const owner = addressOwner(project.devices ?? [], address)?.device; return owner ? deviceName(owner) || owner.address : null; },
        preview: (dev) => api.projects.previewSourceDevice(prj.id, source, dev),
        restore: async (dev, body) => {
          try {
            await beforeRestore?.(prj.id);
          } catch (e) {
            touched ||= !e?.untouched;
            throw e;
          }
          touched = true;
          return api.projects.restoreSourceDevice(prj.id, source, dev, body);
        },
      });
      close();
      out = await dlg.result;
    } catch (e) {
      close();
      setStatus(t('Zurückholen eines Geräts fehlgeschlagen: {error}', { error: errorText(e) }), e);
    } finally {
      await cleanup();
    }
    const reportReload = () => { if (reloadError) setStatus(t('Das Projekt ließ sich nicht neu laden: {error}', { error: errorText(reloadError) }), reloadError); };
    if (!out) { reportReload(); return touched; }
    const name = deviceName(out.device);
    const message = out.address
      ? t('„{name}“ wurde als {address} zurückgeholt. Das Gerät gilt als nicht programmiert.', { name, address: out.address })
      : t('„{name}“ wurde in Linie {line} geparkt, ohne physikalische Adresse. Das Gerät gilt als nicht programmiert.', { name, line: out.line });
    const notes = restoreReportBlocks(out.report, style);
    const differs = restoreReportBlocks({ ...out.report, productAdded: false }, style).length > 0;
    setStatus(out.address ? t('„{name}“ wurde als {address} zurückgeholt.', { name, address: out.address }) : t('„{name}“ wurde geparkt in Linie {line} zurückgeholt.', { name, line: out.line }));
    reportReload();
    await ask(message, { title: t('Gerät zurückgeholt'), icon: differs ? 'alert-outline' : 'information-outline', content: notes, buttons: [{ label: t('OK'), value: true, primary: true }] });
    return true;
  }

  async function download(prj, row) {
    try {
      const { blob, name } = await api.backups.file(prj.id, row.ref.id);
      saveBlob(blob, name);
      setStatus(t('Sicherung „{name}“ heruntergeladen.', { name }));
      return true;
    } catch (e) { setStatus(t('Herunterladen fehlgeschlagen: {error}', { error: errorText(e) }), e); return false; }
  }

  async function removeRow(prj, row) {
    const text = t('Sicherung vom {date} endgültig löschen?', { date: fmtWhen(row.created) });
    if (!(await ask(`${text}\n\n${t('Das lässt sich nicht rückgängig machen.')}`, { title: t('Sicherung löschen'), kind: 'danger', icon: 'alert-outline', buttons: NO_YES() }))) return false;
    try {
      if (row.kind === 'backup') await api.backups.remove(prj.id ?? prj, row.ref.id);
      else await api.projects.removeCheckpoint(prj.id, row.ref.id);
      setStatus(t('Sicherung gelöscht.'));
      return true;
    } catch (e) { setStatus(t('Löschen fehlgeschlagen: {error}', { error: errorText(e) }), e); return false; }
  }

  const COLUMNS = () => [
    { key: 'kind', label: pt('Sicherung', 'Art'), width: '120px' },
    { key: 'name', label: t('Text / Anlass'), width: 'minmax(0, 1fr)' },
    { key: 'created', label: t('Datum'), width: '170px' },
    { key: 'size', label: t('Größe'), width: '80px', cls: 'is-right' },
  ];
  async function openProject(prj) {
    if (running) { setStatus(t('Es läuft bereits ein Import oder Export.'), 'hint'); return; }
    running = true;
    const origin = document.activeElement;
    let device = null;
    try {
      let data;
      try { data = await api.projects.snapshots(prj.id); } catch (e) { setStatus(t('Sicherungen von „{name}“ nicht lesbar: {error}', { name: prj.name, error: errorText(e) }), e); return; }
      const reload = async () => {
        try { const d = await api.projects.snapshots(prj.id);
          dlg.update({ rows: snapshotRows(d), foot: checkpointsFoot(d) }); } catch (e) { setStatus(errorText(e), e); }
      };
      const dlg = createSnapshotDialog(document.body, {
        title: t('Sicherungen – Projekt „{name}“', { name: prj.name }), icon: 'history',
        columns: COLUMNS(), rows: snapshotRows(data), foot: checkpointsFoot(data),
        empty: t('Noch keine Sicherungen. Checkpoints entstehen vor kritischen Änderungen und im eingestellten Takt, eine tägliche Sicherung bei Änderungen, eine manuelle legt „Sicherung erstellen …“ an.'),
        note: t('Checkpoints (Rücksprung zwischen Versionen) entstehen vor kritischen Änderungen (Löschen, Applikationswechsel …) und im eingestellten Takt und bleiben 24 Stunden. Automatische Sicherungen entstehen täglich bei Änderungen; ältere werden nach den Einstellungen („Sicherung“) entfernt. Manuelle Sicherungen werden nie automatisch gelöscht. Zurücksetzen setzt das Projekt auf den gewählten Stand – vorher entsteht ein Checkpoint.'),
        actions: [
          { id: 'create', label: t('Sicherung erstellen …'), icon: 'content-save-outline', enabled: () => true },
          { id: 'restore', label: t('Zurücksetzen …'), icon: 'backup-restore', dbl: true, enabled: (r) => !!r },
          ...(readOnly?.(prj.id) ? [] : [{ id: 'device', label: t('Gerät zurückholen …'), icon: 'file-restore-outline', enabled: (r) => !!r }]),
          { id: 'download', label: pt('Sicherung', 'Herunterladen'), icon: 'download-outline', enabled: (r) => r?.kind === 'backup' },
          { id: 'remove', label: t('Löschen …'), icon: 'delete-outline' },
        ],
        async onAction(id, row) {
          let changed = false;
          if (id === 'create') changed = !!(await createManual(prj));
          else if (id === 'restore') { await restore(prj, row); changed = true; }
          else if (id === 'device') {
            device = restoreDevice(prj, row, () => dlg.destroy()).then((did) => { if (did) onChanged?.(); });
            return;
          }
          else if (id === 'download') await download(prj, row);
          else if (id === 'remove') changed = await removeRow(prj, row);
          if (changed) { await reload(); onChanged?.(); }
        },
      });
      await dlg.result;
      await device;
    } finally {
      running = false;
      if (device && (!document.activeElement || document.activeElement === document.body) && origin?.isConnected) origin.focus();
    }
  }

  return { openProject, createManual, busy: () => running };
}
