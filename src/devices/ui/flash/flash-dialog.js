import { el } from '../../../shared/ui/dom.js';
import { createDialogFrame } from '../../../shared/ui/dialog-frame.js';
import { uiSelect, labelSelect } from '../../../shared/ui/ui-select.js';
import { t, pt } from '../../../shared/ui/i18n.js';
import { ask as askDialog } from '../../../shared/ui/dialog.js';
import { errorText as apiErrorText } from '../labels.js';
import { writeClipboard } from '../../../shared/ui/app-context-menu.js';
import { formatTrace } from '../../flash-web/esp-rom.mjs';
import { judge, bestWay, chipChoiceNeeded, sizeText, wayLabel, kindText, knxText, progressView, resultView, transferBytes, errorText } from './flash-model.js';
import { flashEspViaWebSerial } from './esp-flash.js';
import { issueTexts, estimateText } from '../files/files-model.js';
import { catalogOf, defaultApp, releasesOf, zipAssets, fileChoices, variantWarning } from './flash-catalog.js';

const IMPORTED = '~imported';
const safeName = (f) => String(f?.name ?? '').split(/[\\/]/).pop();

export function createFlashDialog({ host = document.body, store, deviceName = '', ways = [], firmware = null, flashEsp = flashEspViaWebSerial, ask = askDialog, deviceId = null, beforeFlash = async () => {}, copy = writeClipboard } = {}) {
  const S = { phase: 'choose', file: null, analysis: null, inspecting: false, inspectError: '', way: ways[0] ?? null, confirmed: false, password: '', progress: null, result: null, mode: null, cancelable: false, source: 'file', variantConfirmed: false, deviceChip: '', chipConfirmed: false };
  let resolve;
  const result = new Promise((r) => { resolve = r; });
  let closed = false;
  let abort = null;
  let jobId = null;
  let runNo = null;
  let offStore = () => {};
  const cat = { model: null, imported: false, app: null, release: null, asset: null, includePre: false, state: 'idle', progress: null, files: [], file: '', info: null, error: '', cached: null };
  const variantWarn = () => (S.source === 'catalog' && cat.state === 'ready' ? variantWarning(cat.files, S.way, deviceId, cat.file) : null);
  const hasCatalog = typeof store.catalogAsset === 'function';
  const importedAssets = () => (store.state?.imports ?? []).filter((i) => i.hasFirmware).map((i) => ({ name: i.name, size: i.size, sha256: i.sha256 ?? null, url: null, import: i.sha256 ?? i.id }));
  const keyOf = (a) => a.import ?? a.url;
  const assetsNow = () => (cat.imported ? importedAssets() : zipAssets(cat.release));
  const offAsset = store.on?.((e) => { if (e.kind === 'assetload' && cat.asset && e.event?.url === cat.asset.url && cat.state === 'loading') { cat.progress = e.event; drawLoadProgress(); } }) ?? (() => {});

  const frame = createDialogFrame({
    kind: 'info', size: 'l', title: t('Firmware auf „{name}“ aufspielen', { name: deviceName }), icon: 'flash-outline', className: 'flash-dialog form-dialog', enterSubmits: false,
    onCancel: () => { if (S.phase === 'choose') close(null); else if (S.phase === 'done') close(S.result?.ok ? { ok: true, mode: S.mode } : null); },
  });
  const dlg = frame.dialog;
  const content = el('div', 'flash-content');
  frame.body.append(content);
  let selSeq = 0;
  const fileInput = el('input', 'flash-file-input', { type: 'file', accept: '.uf2,.bin,.gz', hidden: true, tabindex: '-1' });

  const verdict = () => (S.analysis && S.way ? judge(S.way, S.analysis, { deviceChip: S.deviceChip || null }) : null);
  const needsChip = () => chipChoiceNeeded(S.way, S.analysis);
  const canStart = () => {
    const v = verdict();
    return S.phase === 'choose' && Boolean(v?.ok) && (!v.warn || S.confirmed) && (!variantWarn() || S.variantConfirmed) && (!needsChip() || (S.deviceChip && S.chipConfirmed));
  };

  let flashingMarked = false;
  function markFlashing(on) {
    if (flashingMarked === on) return;
    flashingMarked = on;
    store.setFlashing?.(on);
  }

  function close(value) {
    if (closed) return;
    closed = true;
    markFlashing(false);
    offStore();
    offAsset();
    frame.close();
    resolve(value);
  }

  function draw() {
    const v = verdict();
    const parts = [];
    if (S.phase === 'choose') {
      if (ways.length > 1) {
        const group = el('div', 'ui-radio-group', { role: 'radiogroup', 'aria-label': pt('Flashen', 'Weg') });
        for (const w of ways) {
          const input = el('input', '', { type: 'radio', name: 'flash-way', value: w.id, ...(w === S.way ? { checked: true } : {}) });
          input.addEventListener('change', () => selectWay(w.id));
          group.append(el('label', 'ui-radio', {}, input, el('span', '', { text: wayLabel(w) })));
        }
        parts.push(el('div', 'flash-ways', {}, el('span', 'form-label', { text: pt('Flashen', 'Weg') }), group));
      } else if (S.way) parts.push(el('p', 'flash-way-one', { text: t('Weg: {way}', { way: wayLabel(S.way) }) }));
      if (hasCatalog) {
        const src = el('div', 'ui-radio-group', { role: 'radiogroup', 'aria-label': t('Quelle') });
        for (const [id, label] of [['file', t('Datei vom Rechner')], ['catalog', t('Aus dem Katalog')]]) {
          const input = el('input', '', { type: 'radio', name: 'flash-source', value: id, ...(S.source === id ? { checked: true } : {}) });
          input.addEventListener('change', () => setSource(id));
          src.append(el('label', 'ui-radio', {}, input, el('span', '', { text: label })));
        }
        parts.push(el('div', 'flash-ways', {}, el('span', 'form-label', { text: t('Quelle') }), src));
      }
      if (S.source === 'catalog') parts.push(...catalogParts());
      else {
        const pick = el('button', 'msg-btn', { type: 'button', 'data-action': 'pick', text: t('Datei wählen …') });
        pick.addEventListener('click', () => fileInput.click());
        parts.push(el('div', 'flash-file', {}, pick, el('span', 'flash-file-name', { text: S.file ? safeName(S.file) : t('Keine Datei gewählt') })));
      }
      if (S.inspecting) parts.push(el('p', 'flash-info', { text: t('Datei wird geprüft …') }));
      if (S.inspectError) parts.push(el('p', 'flash-reject', { role: 'alert', text: S.inspectError }));
      if (S.analysis) {
        parts.push(el('p', 'flash-info', { 'data-role': 'kind', text: t('Erkannt: {kind}', { kind: kindText(S.analysis) }) }));
        const knx = knxText(S.analysis);
        if (knx) parts.push(el('p', 'flash-info', { text: knx }));
        for (const n of v?.notes ?? []) parts.push(el('p', 'flash-info', { text: n }));
        if (v?.reject) parts.push(el('p', 'flash-reject', { role: 'alert', 'data-role': 'reject', text: v.reject.text }));
        if (v?.warn) {
          const box = el('input', 'ui-checkbox', { type: 'checkbox', ...(S.confirmed ? { checked: true } : {}) });
          box.addEventListener('change', () => setConfirmed(box.checked));
          parts.push(el('div', 'form-note is-warning', { role: 'alert', 'data-role': 'warn' }, el('p', '', { text: v.warn.text }), el('label', 'flash-confirm', {}, box, el('span', '', { text: t('Trotzdem aufspielen') }))));
        }
      }
      if (needsChip()) {
        const sel = uiSelect('ui-select form-select', { 'aria-label': t('Chip des Geräts') }, [{ value: '', label: t('– bitte wählen –') }, ...[['esp', 'ESP32'], ['rp2040', 'RP2040'], ['rp2350', 'RP2350']].filter(([v]) => !S.way.chipKnown || v !== 'esp').map(([v, l]) => ({ value: v, label: l }))]);
        sel.value = S.deviceChip;
        sel.addEventListener('change', () => setDeviceChip(sel.value));
        const ok = el('input', 'ui-checkbox', { type: 'checkbox', ...(S.chipConfirmed ? { checked: true } : {}) });
        ok.addEventListener('change', () => setChipConfirmed(ok.checked));
        parts.push(el('div', 'form-note is-warning', { 'data-role': 'chip' }, el('p', '', { text: t('Der Chip dieses Geräts ist nicht bekannt. Bitte angeben, was für ein Gerät es ist:') }), sel, el('label', 'flash-confirm', {}, ok, el('span', '', { text: t('Ich bestätige den Chip des Geräts') }))));
      }
      if (S.way?.id === 'esp-usb' && S.way.local) {
        parts.push(el('p', 'flash-info', { 'data-role': 'pick', text: t('Das Programm spricht den Anschluss „{port}“ selbst an – ohne Auswahlfenster und ohne Erlaubnis des Browsers.', { port: S.way.path }) }));
      } else if (S.way?.id === 'esp-usb' && S.way.granted) {
        parts.push(el('p', 'flash-info', { 'data-role': 'pick', text: t('Es wird die im Browser freigegebene Schnittstelle dieses Eintrags benutzt; ein Auswahlfenster erscheint nicht.') }));
      } else if (S.way?.id === 'esp-usb' && !S.way.portName) {
        parts.push(el('p', 'flash-info', { 'data-role': 'pick', text: S.way.comName ? t('Im Auswahlfenster des Browsers bitte den Eintrag mit dem Anschluss „{port}“ wählen (z. B. „USB-SERIAL CH340 ({port})“). Es werden nur Geräte mit derselben USB-Kennung angeboten.', { port: S.way.comName }) : t('Im Auswahlfenster des Browsers bitte das Gerät wählen. Es werden nur Geräte mit derselben USB-Kennung angeboten.') }));
        parts.push(el('p', 'flash-info', { text: t('In der Desktop-Version ist keine Auswahl nötig.') }));
      }
      if (S.way?.id === 'ota') {
        const pw = el('input', 'form-input', { type: 'password', autocomplete: 'new-password', value: S.password, 'aria-label': t('Passwort des Geräts') });
        pw.addEventListener('input', () => { S.password = pw.value; });
        parts.push(el('label', 'form-field', {}, el('span', 'form-label', { text: t('Passwort des Geräts (nur falls eines gesetzt ist)') }), pw));
      }
    } else {
      parts.push(el('p', 'flash-info', { text: S.file ? t('Datei: {name}', { name: safeName(S.file) }) : '' }));
      if (S.phase === 'running') {
        const view = progressView(S.mode, S.progress ?? {});
        const fill = el('div', 'import-bar-fill');
        fill.style.width = `${Math.round((view.fraction ?? 0) * 100)}%`;
        parts.push(el('div', 'import-progress', { 'data-role': 'progress' }, el('div', 'import-bar', {}, fill), el('span', 'import-count', { text: view.fraction === null ? '' : `${Math.round(view.fraction * 100)} %` })));
        parts.push(el('p', 'flash-info', { 'data-role': 'phase', text: view.text }));
        if (S.mode === 'rp') parts.push(el('p', 'flash-info', { text: t('Das Gerät bitte nicht trennen.') }));
        if (S.mode === 'knx') parts.push(el('p', 'flash-info', { text: t('Datei und Gerät werden geprüft. Danach läuft die Übertragung im Reiter „Dateien“ des Geräts weiter.') }));
      } else {
        const r = S.result;
        parts.push(el('p', r.ok ? 'flash-ok' : 'flash-reject', { role: 'alert', 'data-role': 'result', text: r.text }));

        if (r.hint) parts.push(el('p', 'form-note is-warning', { text: r.hint }));
        if (r.trace?.length) {
          const last = r.lastStep;
          if (last) parts.push(el('p', 'flash-info', { 'data-role': 'laststep', text: t('Letzter Schritt: {step}', { step: `${last.step}${last.detail ? ` ${last.detail}` : ''}` }) }));
          const b = el('button', 'msg-btn', { type: 'button', 'data-action': 'copy-details', text: S.copied ? t('Kopiert.') : t('Details kopieren') });
          b.addEventListener('click', copyDetails);
          parts.push(el('div', 'flash-file', {}, b));
          if (S.copyFailed) parts.push(el('p', 'flash-reject', { role: 'alert', 'data-role': 'copy-failed', text: t('Kopieren nicht möglich – der Browser verweigert den Zugriff auf die Zwischenablage.') }));
        }
      }
    }
    content.replaceChildren(...parts, fileInput);
    drawButtons();
  }

  function paintLoad(fill, count, phase) {
    const p = cat.progress;
    fill.style.width = `${p?.total ? Math.round((p.done / p.total) * 100) : 0}%`;
    count.textContent = p?.total ? `${Math.round((p.done / p.total) * 100)} %` : '';
    phase.textContent = p?.phase === 'verify' ? t('Prüfsumme wird geprüft …') : t('Laden: {done} von {total}', { done: sizeText(p?.done ?? 0), total: sizeText(p?.total ?? cat.asset?.size ?? 0) });
  }
  function drawLoadProgress() {
    const fill = content.querySelector('[data-role="cat-progress"] .import-bar-fill');
    const count = content.querySelector('[data-role="cat-progress"] .import-count');
    const phase = content.querySelector('[data-role="cat-phase"]');
    if (S.phase !== 'choose' || cat.state !== 'loading' || !fill || !count || !phase) { draw(); return; }
    paintLoad(fill, count, phase);
  }

  function drawButtons() {
    const btn = (text, action, { primary = false, disabled = false } = {}) => {
      const b = el('button', 'msg-btn' + (primary ? ' is-primary' : '') + (action === 'cancel' ? ' is-cancel' : ''), { type: 'button', 'data-action': action, text });
      b.disabled = disabled;
      b.addEventListener('click', () => ({ start, cancel, close: () => close(S.result?.ok ? { ok: true, mode: S.mode } : null) })[action]());
      return b;
    };
    if (S.phase === 'choose') frame.setButtons([btn(t('Aufspielen'), 'start', { primary: true, disabled: !canStart() }), btn(t('Abbrechen'), 'cancel')]);
    else if (S.phase === 'running') frame.setButtons([btn(t('Abbrechen'), 'cancel', { disabled: !S.cancelable })]);
    else frame.setButtons([btn(t('Schließen'), 'close', { primary: true })]);
    frame.setLocked(S.phase === 'running');
    frame.setKind(S.phase === 'done' && !S.result?.ok && !S.result?.unconfirmed ? 'error' : 'info');
    if (focusPhase !== S.phase) {
      focusPhase = S.phase;
      if (S.phase === 'done') frame.focusDefault();
      else if (S.phase === 'choose') focusFirst();
    }
  }
  let focusPhase = null;
  function focusFirst() {
    const first = content.querySelector('.ui-radio-group input:checked') ?? content.querySelector('button, .ui-sel, input:not([hidden])');
    (first ?? frame.foot.querySelector('button:not(:disabled)'))?.focus?.();
  }

  const select = (label, value, options, onChange, extra = {}) => {
    const id = `flash-sel-${++selSeq}`;
    const sel = uiSelect('ui-select form-select', { id, ...extra }, options.map((o) => ({ value: o.value, label: o.text })));
    sel.value = value;
    sel.addEventListener('change', () => onChange(sel.value));
    const lab = el('label', 'form-label', { for: id, text: label });
    labelSelect(lab, sel);
    return el('div', 'form-field', {}, lab, sel);
  };

  function catalogParts() {
    const out = [];
    if (cat.error) { out.push(el('p', 'flash-reject', { role: 'alert', 'data-role': 'cat-error', text: cat.error })); if (!cat.model) return out; }
    if (!cat.model) return [el('p', 'flash-info', { text: t('Der Katalog wird geladen …') })];
    const apps = cat.model.apps.filter((a) => a.releases.length);
    const hasImports = importedAssets().length > 0;
    out.push(select(t('Anwendung'), cat.imported ? IMPORTED : cat.app?.key ?? '', [{ value: '', text: t('– bitte wählen –') }, ...apps.map((a) => ({ value: a.key, text: a.repository })), ...(hasImports ? [{ value: IMPORTED, text: t('Importiert') }] : [])], selectApp, { 'data-role': 'cat-app' }));
    if (!cat.app && !cat.imported) { if (!defaultApp(cat.model, firmware)) out.push(el('p', 'flash-info', { text: t('Zu dieser Firmware-Nummer gibt es keine Anwendung im Katalog – bitte eine wählen.') })); return out; }
    const zips = assetsNow();
    if (!cat.imported) {
      const rels = releasesOf(cat.app, cat.includePre);
      const pre = el('input', 'ui-checkbox', { type: 'checkbox', ...(cat.includePre ? { checked: true } : {}) });
      pre.addEventListener('change', () => setIncludePre(pre.checked));
      out.push(select(t('Release'), cat.release?.tag ?? '', rels.map((r) => ({ value: r.tag, text: `${r.tag}${r.prerelease ? ` (${t('Vorabversion')})` : ''}${r.publishedAt ? ` – ${r.publishedAt.slice(0, 10)}` : ''}` })), selectRelease, { 'data-role': 'cat-release' }));
      out.push(el('label', 'flash-confirm', {}, pre, el('span', '', { text: t('Auch Vorabversionen (dev, beta) zeigen') })));
      if (!cat.release) return out;
      if (!zips.length) { out.push(el('p', 'flash-info', { text: t('Dieses Release hat kein Zip-Paket.') })); return out; }
    }
    if (zips.length > 1 || cat.imported) out.push(select(t('Paket'), cat.asset ? keyOf(cat.asset) : '', zips.map((a) => ({ value: keyOf(a), text: `${a.name} (${sizeText(a.size ?? 0)})` })), selectAsset, { 'data-role': 'cat-asset' }));
    if (cat.asset) {
      if (cat.state === 'loading') {
        const fill = el('div', 'import-bar-fill');
        const count = el('span', 'import-count');
        const phase = el('p', 'flash-info', { 'data-role': 'cat-phase' });
        paintLoad(fill, count, phase);
        out.push(el('div', 'import-progress', { 'data-role': 'cat-progress' }, el('div', 'import-bar', {}, fill), count), phase);
      } else if (cat.state !== 'ready') {
        const b = el('button', 'msg-btn', { type: 'button', 'data-action': 'cat-load', text: cat.cached ? t('Aus dem Zwischenspeicher öffnen') : t('Laden') });
        b.addEventListener('click', loadAsset);
        out.push(el('div', 'flash-file', {}, b, el('span', 'flash-file-name', { text: `${cat.asset.name} (${sizeText(cat.asset.size ?? 0)})${cat.cached ? ` – ${t('schon geladen')}` : ''}` })));
      } else {
        out.push(el('p', 'flash-info', { 'data-role': 'cat-info', text: cat.asset.import ? t('{name} (importiert) geladen.', { name: cat.asset.name }) : cat.info.verified ? t('{name} geladen, Prüfsumme (SHA-256) vom Katalog bestätigt.', { name: cat.asset.name }) : t('{name} geladen, aber der Katalog nennt keine Prüfsumme (SHA-256 {sha}).', { name: cat.asset.name, sha: cat.info.sha256.slice(0, 12) }) }));
        const { list, preferred, variant } = fileChoices(cat.files, S.way, deviceId);
        if (!list.length) out.push(el('p', 'flash-reject', { role: 'alert', 'data-role': 'cat-nofit', text: cat.files.length ? t('Im Paket liegt keine Datei, die zum gewählten Weg passt.') : t('Im Paket liegen keine Firmware-Dateien (.uf2, .bin).') }));
        else {
          if (!preferred && !cat.file && variant.variants.length > 1) out.push(el('p', 'form-note is-warning', { role: 'alert', 'data-role': 'cat-variant', text: t('Die Hardware-Variante des Geräts ist nicht bekannt bzw. passt zu keiner Datei – bitte die passende Variante wählen.') }));
          const vw = variantWarn();
          if (vw) {
            const box = el('input', 'ui-checkbox', { type: 'checkbox', ...(S.variantConfirmed ? { checked: true } : {}) });
            box.addEventListener('change', () => setVariantConfirmed(box.checked));
            out.push(el('div', 'form-note is-warning', { role: 'alert', 'data-role': 'cat-variant-warn' }, el('p', '', { text: t('Die Datei gehört zur Variante „{variant}“, das Gerät meldet „{device}“. Das ist wahrscheinlich die falsche Platine – wirklich aufspielen?', { variant: vw.variant, device: vw.deviceId }) }), el('label', 'flash-confirm', {}, box, el('span', '', { text: t('Trotzdem aufspielen') }))));
          }
        }
        if (list.length) out.push(select(t('Datei im Paket'), cat.file, [{ value: '', text: t('– bitte wählen –') }, ...list.map((x) => ({ value: x.name, text: x.label }))], selectCatalogFile, { 'data-role': 'cat-file' }));
        if (list.length && !cat.file) out.push(el('p', 'flash-info', { 'data-role': 'cat-file-hint', text: t('Bitte eine Datei im Paket wählen – erst dann lässt sich aufspielen.') }));
      }
    }
    return out;
  }

  async function setSource(src) {
    if (S.phase !== 'choose' || (src !== 'file' && src !== 'catalog')) return;
    S.source = src;
    if (src === 'catalog' && !cat.model && !cat.error) await initCatalog();
    draw();
  }

  async function initCatalog() {
    cat.error = '';
    let state = store.state?.catalog;
    if (!state?.releases) { try { await store.loadCatalog?.(); state = store.state?.catalog; } catch (e) { cat.error = apiErrorText(e); } }
    try { await store.loadImports?.(); } catch { }
    cat.model = catalogOf(state);
    if (!cat.model) { cat.error ||= t('Der Katalog ist nicht geladen. Bitte im Reiter „Katalog“ aktualisieren.'); return; }
    const hit = defaultApp(cat.model, firmware);
    cat.app = hit?.app ?? null;
    cat.includePre = hit ? hit.prerelease : false;
    await pickRelease(releasesOf(cat.app, cat.includePre)[0] ?? null);
  }

  async function pickRelease(release) {
    cat.release = release;
    const zips = zipAssets(release);
    cat.asset = zips.length ? zips[0] : null;
    cat.state = 'idle'; cat.files = []; cat.file = ''; cat.info = null; cat.progress = null; cat.cached = null;
    resetFile();
    if (cat.asset) await checkCached();
  }
  async function checkCached() {
    try { cat.cached = (await store.catalogAssetState?.(cat.asset.url))?.cached === true; } catch { cat.cached = null; }
  }
  function resetFile() { S.file = null; S.analysis = null; S.inspecting = false; S.inspectError = ''; S.confirmed = false; S.variantConfirmed = false; }

  async function selectApp(key) {
    cat.imported = key === IMPORTED;
    cat.app = cat.imported ? null : cat.model?.apps.find((a) => a.key === key) ?? null;
    if (cat.imported) pickImported(); else await pickRelease(releasesOf(cat.app, cat.includePre)[0] ?? null);
    draw();
  }
  function pickImported() {
    cat.release = null;
    cat.asset = importedAssets()[0] ?? null;
    cat.state = 'idle'; cat.files = []; cat.file = ''; cat.info = null; cat.progress = null; cat.cached = null;
    resetFile();
  }
  async function setIncludePre(flag) {
    cat.includePre = flag === true;
    await pickRelease(releasesOf(cat.app, cat.includePre)[0] ?? null);
    draw();
  }
  async function selectRelease(tag) {
    await pickRelease(releasesOf(cat.app, cat.includePre).find((r) => r.tag === tag) ?? null);
    draw();
  }
  async function selectAsset(key) {
    cat.asset = assetsNow().find((a) => keyOf(a) === key) ?? null;
    cat.state = 'idle'; cat.files = []; cat.file = ''; cat.info = null; cat.cached = null;
    resetFile();
    if (cat.asset && !cat.asset.import) await checkCached();
    draw();
  }

  async function loadAsset() {
    if (!cat.asset || cat.state === 'loading') return;
    cat.state = 'loading'; cat.error = ''; cat.progress = { phase: 'download', done: 0, total: cat.asset.size ?? 0 };
    draw();
    try {
      const r = await store.catalogAsset(cat.asset.import ? { import: cat.asset.import } : { url: cat.asset.url, sha256: cat.asset.sha256 });
      cat.files = r.files ?? [];
      cat.info = { sha256: r.sha256, verified: r.verified === true, cached: r.cached === true };
      cat.state = 'ready';
      const { preferred } = fileChoices(cat.files, S.way, deviceId);
      cat.file = '';
      draw();
      if (preferred) await selectCatalogFile(preferred);
    } catch (e) {
      cat.state = 'idle';
      cat.error = apiErrorText(e);
    }
    draw();
  }

  async function selectCatalogFile(name) {
    cat.file = name;
    S.variantConfirmed = false;
    if (!name) { resetFile(); draw(); return; }
    const entry = cat.files.find((x) => x.name === name);
    await chooseFile({ name: entry?.base ?? name, catalog: { ...(cat.asset.import ? { import: cat.asset.import } : { url: cat.asset.url }), sha256: cat.info?.sha256 ?? cat.asset.sha256, file: name } });
  }

  function selectWay(id) {
    const w = ways.find((x) => x.id === id);
    if (!w || S.phase !== 'choose') return;
    S.way = w;
    S.confirmed = false;
    S.deviceChip = '';
    S.chipConfirmed = false;
    if (S.source === 'catalog' && cat.state === 'ready') { const { preferred } = fileChoices(cat.files, S.way, deviceId); draw(); selectCatalogFile(preferred ?? ''); return; }
    draw();
  }

  function setConfirmed(flag) { S.confirmed = flag === true; drawButtons(); }
  function setVariantConfirmed(flag) { S.variantConfirmed = flag === true; drawButtons(); }
  function setDeviceChip(v) { S.deviceChip = ['esp', 'rp2040', 'rp2350'].includes(v) ? v : ''; S.chipConfirmed = false; draw(); }
  function setChipConfirmed(flag) { S.chipConfirmed = flag === true; drawButtons(); }
  function setPassword(text) { S.password = String(text ?? ''); }

  async function chooseFile(file) {
    if (!file || S.phase !== 'choose') return;
    S.file = file;
    S.analysis = null;
    S.inspectError = '';
    S.confirmed = false;
    S.inspecting = true;
    draw();
    try {
      const a = await store.flashInspect(file.catalog ? null : file, { name: safeName(file), firmware, ...(file.catalog ? { catalog: file.catalog } : {}) });
      if (closed || S.file !== file) return;
      S.analysis = a;
      S.way = file.catalog && S.way && judge(S.way, a).ok ? S.way : bestWay(ways, a);
    } catch (e) {
      if (closed || S.file !== file) return;
      S.inspectError = apiErrorText(e);
    }
    S.inspecting = false;
    draw();
  }

  const fileArg = () => (S.file.catalog ? null : S.file);
  const catOpt = () => (S.file.catalog ? { catalog: S.file.catalog } : {});

  function confirmText(plan) {
    const lines = [t('Firmware „{file}“ auf „{name}“ aufspielen?', { file: safeName(S.file), name: deviceName })];
    if (plan.mode === 'rp' && S.way.id === 'rp-usb') lines.push(t('Das Gerät speichert seine Zustände und startet danach im Bootloader neu. Währenddessen ist es nicht erreichbar.'));
    else if (plan.mode === 'rp') lines.push(t('Die Datei wird auf das Bootloader-Laufwerk kopiert; das Gerät startet danach mit der neuen Firmware.'));
    else if (plan.mode === 'ota') lines.push(t('Das Gerät lädt die Firmware über das Netzwerk und startet danach neu.'));
    else if (plan.mode === 'knx') {
      lines.push(t('Die Datei wird über den KNX-Bus nach /firmware.bin im Gerät übertragen; danach startet das Gerät neu und installiert sie.'));
      const time = estimateText(transferBytes(S.analysis));
      if (time) lines.push(t('Das dauert bei 400 bis 570 Byte/s etwa {time}. Währenddessen belegt der Vorgang einen Tunnel der KNX-Schnittstelle.', { time }));
      lines.push(t('Der Fortschritt steht danach im Reiter „Dateien“ des Geräts; die übrige Anwendung bleibt bedienbar.'));
    }
    else if (plan.kind === 'factory') lines.push(t('Das komplette Image ersetzt Bootloader, Partitionstabelle und Anwendung im Flash des ESP32.'));
    else lines.push(t('Die Anwendung im Flash des ESP32 wird ersetzt; das Gerät startet danach neu.'));
    return lines.join('\n\n');
  }

  async function start() {
    const v = verdict();
    if (!canStart()) return;
    const plan = v.plan;
    const go = await ask(confirmText(plan), { title: t('Firmware aufspielen'), kind: 'warning', icon: 'flash-alert-outline', buttons: [{ label: t('Aufspielen'), value: true }, { label: t('Abbrechen'), value: false, primary: true }] });
    if (!go || closed || S.phase !== 'choose') return;
    S.phase = 'running';
    markFlashing(true);
    S.mode = plan.mode;
    S.progress = { phase: plan.mode === 'esp' ? 'reset' : plan.mode === 'knx' ? 'connect' : 'check' };
    S.cancelable = plan.mode !== 'rp';
    draw();
    const confirm = [v.warn && S.confirmed ? 'mismatch' : null, variantWarn() && S.variantConfirmed ? 'variant' : null].filter(Boolean).join(',') || undefined;
    const rpChip = plan.mode === 'rp' || (plan.mode === 'ota' && plan.chip !== 'esp');
    try {
      if (plan.mode === 'esp' && !S.way.local) await beforeFlash(S.way);
      if (plan.mode === 'esp' && !S.way.local) await runEsp(plan);
      else if (plan.mode === 'knx') await runKnx();
      else await runServer(plan, confirm, rpChip);
    } catch (e) {
      finish({ ok: false, error: e?.code ?? 'internal' }, plan.mode, rpChip, e);
    }
  }

  async function runEsp(plan) {
    abort = new AbortController();
    try {
      const image = new Uint8Array(S.file.catalog ? await store.catalogAssetFile(S.file.catalog) : await S.file.arrayBuffer());
      const ident = S.way.ident ? { vendorId: S.way.ident.vendorId, productId: S.way.ident.productId, serialNumber: S.way.ident.serialNumber } : undefined;
      let granted;
      if (S.way.granted) {
        granted = store.portOfUsb?.(S.way.usbId) ?? null;
        if (!granted) throw Object.assign(new Error('port-not-found'), { code: 'port-not-found' });
      }
      const r = await flashEsp({ portName: S.way.portName ?? undefined, port: granted ?? undefined, ident, image, kind: plan.kind, signal: abort.signal, onProgress: (p) => { S.progress = p; draw(); } });
      if (r?.info) {
        try { await store.reportEspInfo(r.info, S.way.comName ?? null); } catch (e) { console.warn('Gerätedaten konnten nicht gemeldet werden', e); }
      }
      finish({ ok: true }, 'esp', false);
    } catch (e) {
      finish({ ok: false, error: e?.code ?? 'internal' }, 'esp', false, e);
    } finally {
      if (S.way.usbId) store.releasedUsb?.(S.way.usbId);
    }
  }

  function runServer(plan, confirm, rpChip) {
    return new Promise((resolveRun, rejectRun) => {

      const apply = (ev) => {
        if (!ev || ev.id !== jobId || ev.run !== runNo || closed) return;
        if (ev.running === false) { offStore(); finish({ ok: ev.ok === true, error: ev.error, hint: ev.hint, message: ev.message, trace: ev.trace, lastStep: ev.lastStep }, plan.mode, rpChip); return; }
        S.progress = ev;
        draw();
      };
      offStore = store.on((e) => { if (e.kind === 'flash') apply(e.event); else if (e.kind === 'loaded' && jobId) {
        const cur = store.state.flash.get(jobId);
        if (!closed && (!cur || cur.run !== runNo)) { offStore(); finish({ ok: false, text: t('Verbindung zum Programm verloren') }, plan.mode, rpChip); return; }
        apply(cur);
      } });
      const name = safeName(S.file);
      const call = plan.mode === 'esp'
        ? store.flashEspUsb(fileArg(), { path: S.way.path, name, ident: S.way.ident?.text, ...catOpt() })
        : plan.mode === 'rp'
        ? store.flashRp(fileArg(), { ...(S.way.id === 'rp-usb' ? { path: S.way.path, ident: S.way.ident?.text } : { drive: S.way.mount, ident: S.way.ident }), name, confirm, ...catOpt() })
        : store.flashOta(fileArg(), { id: S.way.deviceId, name, deviceChip: needsChip() ? S.deviceChip : undefined, host: S.way.host, confirm, password: S.password, ...catOpt() });
      call.then((r) => { jobId = r?.id ?? null; runNo = r?.run ?? null; apply(store.state.flash.get(jobId)); resolveRun(); }, (e) => { offStore(); rejectRun(e); });
    });
  }

  async function runKnx() {
    const name = safeName(S.file);
    const confirm = new Set();
    let force = false;
    for (let round = 0; round < 4; round += 1) {
      let job;
      try {
        job = await store.files.fwupdate(fileArg(), { target: S.way.address, name, confirm: [...confirm].join(',') || undefined, force, ...catOpt() });
      } catch (e) {
        const q = knxQuestion(e);
        if (!q) {
          finish({ ok: false, error: e?.code ?? 'internal', text: e?.code === 'noUpdateSupport' ? errorText('knx', 'noUpdateSupport') : apiErrorText(e) }, 'knx', false);
          return;
        }
        const yes = await ask(q.text, { title: t('Firmware aufspielen'), kind: 'warning', icon: 'alert-outline', buttons: [{ label: t('Trotzdem aufspielen'), value: true }, { label: t('Abbrechen'), value: false, primary: true }] });
        if (closed) return;
        if (!yes) { markFlashing(false); S.phase = 'choose'; S.progress = null; S.cancelable = false; draw(); return; }
        if (q.confirm) confirm.add(q.confirm); else force = true;
        continue;
      }
      close({ ok: true, mode: 'knx', started: true, address: S.way.address, id: job?.id ?? null, run: job?.run ?? null });
      return;
    }
    finish({ ok: false, error: 'internal' }, 'knx', false);
  }

  function knxQuestion(e) {
    if (e?.code === 'firmwareMismatch') return { confirm: 'mismatch', text: [t('Die Firmware passt nicht zum Gerät:'), ...issueTexts(e.params?.issues).map((x) => `• ${x}`), t('Wirklich aufspielen?')].join('\n\n') };
    if (e?.code === 'firmwareUnchecked') return { confirm: 'unchecked', text: [t('Die Datei lässt sich nicht gegen das Gerät prüfen:'), ...issueTexts(e.params?.issues).map((x) => `• ${x}`), t('Wirklich aufspielen?')].join('\n\n') };
    if (e?.code === 'versionIncompatible') return { confirm: null, text: `${apiErrorText(e)}\n\n${t('Wirklich aufspielen?')}` };
    return null;
  }

  function finish(r, mode, rp, error = null) {
    if (S.phase === 'done') return;
    const view = resultView(mode, r, { rp, phase: S.progress?.phase ?? null });
    const own = error && error.status ? (error.code === 'noUpdateSupport' ? errorText('knx', 'noUpdateSupport') : apiErrorText(error)) : (r.text ?? null);
    S.result = { ok: view.ok, unconfirmed: view.unconfirmed === true, text: own ?? view.text, hint: view.hint, trace: error?.trace ?? r.trace ?? null, lastStep: error?.lastStep ?? r.lastStep ?? null, error: error ? { code: error.code, detail: error.detail } : r.error ? { code: r.error, detail: r.message } : null };
    S.copied = false;
    S.copyFailed = false;
    S.mode = mode;
    S.phase = 'done';
    markFlashing(false);
    S.cancelable = false;
    abort = null;
    draw();
  }

  async function copyDetails() {
    const r = S.result;
    if (!r?.trace?.length) return;
    const head = [`${t('OpenKNX Gerätemanager')} – ${deviceName}`, S.way ? wayLabel(S.way) : '', S.file ? safeName(S.file) : ''].filter(Boolean).join(' | ');
    let ok = false;
    try { ok = (await copy(`${head}\n${formatTrace(r.trace, r.error, { error: t('Fehler') })}`)) !== false; } catch { ok = false; }
    S.copied = ok;
    S.copyFailed = !ok;
    draw();
  }

  function cancel() {
    if (S.phase === 'choose') { close(null); return; }
    if (S.phase !== 'running' || !S.cancelable) return;
    if (S.mode === 'esp' && !S.way.local) abort?.abort();
    else if (S.mode === 'knx') store.files.cancel(S.way.address).catch(() => {});
    else if (jobId) store.flashCancel(jobId).catch(() => {});
  }

  fileInput.addEventListener('change', () => { const f = fileInput.files?.[0]; fileInput.value = ''; if (f) chooseFile(f); });

  draw();
  frame.open(host);
  focusFirst();

  return {
    result, element: dlg, chooseFile, selectWay, setSource, selectApp, selectRelease, selectAsset, setIncludePre, loadAsset, selectCatalogFile, setVariantConfirmed, setPassword, setConfirmed, setDeviceChip, setChipConfirmed, start, cancel,
    snapshot: () => ({ source: S.source, catalog: { imported: cat.imported, app: cat.app?.key ?? null, release: cat.release?.tag ?? null, asset: cat.asset?.url ?? null, includePre: cat.includePre, state: cat.state, file: cat.file, files: cat.files, info: cat.info, error: cat.error, cached: cat.cached }, phase: S.phase, way: S.way?.id ?? null, analysis: S.analysis, verdict: verdict(), confirmed: S.confirmed, canStart: canStart(), progress: S.progress, result: S.result }),

  };
}
