import { setValue, fmt, renamedText, atStandard } from '../core/logic.js';
import { N_ } from '../core/i18n.js';
import { activeParamRefs } from '../core/memory.js';
import { decimalComma, floatText, floatDisplay, floatRound, floatStep, sliderStep, singleLine, keepSpaces, timeFormat, timeText, parseTime, checkboxChecked, checkboxOn,
  parseColor, colorValue, ipValue, ipText } from '../core/format.js';
import { findPage, buildPages, textRefsOf } from '../core/model.js';
import { flatPages, multiOf, normalizeMulti, matchRows, refsAt, visibleShared, summaryOf, anyChanged, setAll } from '../core/multi-page.js';
import { setImageSrc } from '../platform/image-src.js';
import { runEventHandler, runCalculations, validationsOf, validateStored, VALIDATION_FAILED, VALIDATION_TIMEOUT } from '../platform/sandbox.js';
import { calcSnapshot } from '../core/calc/plan.js';
import { sourceOf } from '../device/source.js';
import { patternError, typeMessage, textFit, textWarning, charsetText, paramStored, zeroTerminated, effectiveCharset } from '../core/charset.js';
import { el, $ } from './dom.js';
import { highlightOn } from './highlight-layer.js';
import { messageBox } from './dialog.js';
import { createParamOnline } from './param-online.js';
import { createParamApply, createFocusTarget } from './param-apply.js';
import { createDatePicker } from './date-picker.js';
import { createColorPicker } from './color-picker.js';
import { uiSelect, labelSelect } from './ui-select.js';
import { wheelStep } from './wheel-step.js';
import * as i18n from './i18n.js';

export const RADIO_MAX = 2;
const ALLOCATOR_FULL_MSG = N_('Das Modul für das Gerät „{name}“ konnte nicht aktiviert werden, da die Begrenzung der Allokatoren erreicht wurde.');

export function readOnlyEl(t, val, mixed = false) {
  if (t.kind === 'checkbox') return null;
  if (mixed) return el('span', 'ui-readonly is-multi', { text: i18n.t('Mehrfachauswahl') });
  let text = String(val ?? '');
  if (t.kind === 'enum') text = t.enums.find((e) => e.v === String(val))?.text ?? text;
  else if (t.kind === 'float') text = t.fmt ? floatDisplay(t, val, i18n.decSep()) : decimalComma(text, i18n.decSep());
  else if (t.kind === 'time') text = timeText(t, val, i18n.decSep());
  else if (t.kind === 'ip') text = ipText(t, val);
  return el('span', 'ui-readonly', { text });
}

const cellTitle = (label) => (label ? String(label).split(/\r?\n/).map(keepSpaces).join('\n') : false);

export function createParamPage(ctx) {
  let idPrefix = 'p_';
  const sideSetters = { main: new Map(), split: new Map() };
  function sideSetter(ref) {
    const e = sideSetters[ctx.activeArea?.() === 'split' ? 'split' : 'main'].get(ref);
    return e && !e.locked ? e.set : null;
  }
  let hlArea = 'main';
  let inTable = false;
  const colorRecent = [];
  const inputSeq = new WeakMap();
  let multi = null;
  const vis = (nodes) => (multi ? visibleShared(multi, ctx.S.values, nodes) : ctx.visible(nodes));

  function checkText(ctrl, t, ref, st = ctx.S) {
    if (t.kind !== 'text' || !t.size) return null;
    const max = Math.floor(t.size / 8);
    const cs = ctx.charsetOf ? ctx.charsetOf(st) : effectiveCharset(st.model);
    const label = charsetText(cs, i18n.t);
    const stored = paramStored(st.model, ref);
    const zeroTerminate = zeroTerminated(st.model);
    const fit = textFit(ctrl.value, max, cs.charset, { stored, zeroTerminate });
    const info = stored ? i18n.t('{used} von {max} Byte, {charset}', { used: fit.bytes, max: fit.max, charset: label })
      : i18n.t('{used} von {max} Zeichen', { used: fit.bytes, max: fit.max });
    const warning = textWarning(ctrl.value, max, cs.charset, { t: i18n.t, label, stored, zeroTerminate });
    ctrl.classList.toggle('is-warning', !!warning);
    ctrl.title = !warning ? info : fit.overflow ? warning : `${warning}\n${info}`;
    const box = ctrl.parentElement;
    if (box) {
      let icon = box.querySelector(':scope > .param-warning');
      if (warning && !icon) {
        icon = el('span', 'ui-icon mdi mdi-alert param-warning', { role: 'img' });
        ctrl.after(icon);
      }
      if (icon && !warning) icon.remove();
      else if (icon) { icon.title = warning; icon.setAttribute('aria-label', warning); }
    }
    return warning;
  }

  function controlFor(p, t, ref, id, val, ro, set, mixed = false, vals = null, st = ctx.S) {
    const MULTI = i18n.t('Mehrfachauswahl');
    const multiCls = mixed ? ' is-multi' : '';
    switch (t.kind) {
      case 'enum': {
        const enums = t.enums;
        if (t.ui !== 'DropDown' && enums.length <= RADIO_MAX) {
          const g = el('div', 'ui-radio-group', { role: 'radiogroup', id });
          for (const e of enums) {
            const r = el('input', '', { type: 'radio', name: id, value: e.v, checked: !mixed && e.v === val, disabled: ro });
            r.addEventListener('change', () => set(e.v));
            g.append(el('label', 'ui-radio', {}, r, ctx.iconEl(e.icon), el('span', '', { text: singleLine(e.text) })));
          }
          return g;
        }
        const list = enums.map((e) => ({ value: e.v, label: singleLine(e.text), selected: !mixed && e.v === val,
          ...(e.icon && { icon: () => ctx.iconEl(e.icon), align: e.align || 'Left' }) }));
        if (!mixed && !enums.some((e) => e.v === val)) list.unshift({ value: val, label: '', hidden: true, selected: true });
        const s = uiSelect('ui-select', { id, disabled: ro }, list, mixed ? { placeholder: MULTI } : {});
        s.addEventListener('change', () => set(s.value));
        return s;
      }
      case 'checkbox': {
        const c = el('input', 'ui-checkbox', { type: 'checkbox', id, checked: !mixed && checkboxChecked(val), disabled: ro });
        c.indeterminate = mixed;
        c.addEventListener('change', () => set(c.checked ? checkboxOn(t) : '0'));
        return c;
      }
      case 'number': case 'float': {
        const big = t.kind === 'number' && t.size > 53;
        const intOf = (raw) => { const m = /^\s*([+-]?\d+)(?:[.,]\d*)?\s*$/.exec(String(raw)); return m ? BigInt(m[1]) : null; };
        const clampBig = (raw) => {
          const bits = BigInt(Math.min(Math.trunc(t.size), 128));
          let lo = t.signed ? -(1n << (bits - 1n)) : 0n;
          let hi = t.signed ? (1n << (bits - 1n)) - 1n : (1n << bits) - 1n;
          if (Number.isSafeInteger(t.min) && BigInt(t.min) > lo) lo = BigInt(t.min);
          if (Number.isSafeInteger(t.max) && BigInt(t.max) < hi) hi = BigInt(t.max);
          let n = raw === '' ? null : intOf(raw);
          n ??= intOf(p.value) ?? 0n;
          return String(n < lo ? lo : n > hi ? hi : n);
        };
        const clamp = (raw) => {
          if (big) return clampBig(raw);
          let n = Number(String(raw).replace(',', '.'));
          if (raw === '' || Number.isNaN(n)) n = Number(p.value) || 0;
          if (Number.isFinite(t.min)) n = Math.max(t.min, n);
          if (Number.isFinite(t.max)) n = Math.min(t.max, n);
          if (t.kind === 'number') n = Math.round(n);
          else n = floatRound(n, t.fmt, p.value);
          return String(n);
        };
        const rangeText = (v) => (t.kind === 'float' ? floatText(v, i18n.decSep()) : String(v));
        const range = Number.isFinite(t.min) && Number.isFinite(t.max) ? `${rangeText(t.min)} … ${rangeText(t.max)}` : false;
        const parsed = (raw) => {
          const txt = String(raw).trim().replace(',', '.');
          if (t.kind === 'number' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(txt)) return null;
          return txt === '' || Number.isNaN(Number(txt)) ? null : Number(txt);
        };
        const multiRow = mixed || !!vals;
        const commit = (inp, raw, back) => {
          if ((multiRow || raw !== '') && parsed(raw) === null) { inp.value = mixed ? '' : back; return; }
          set(clamp(raw));
        };
        if (t.ui === 'Slider') {
          const wrap = el('div', 'ui-slider');
          const fl = t.kind === 'float';
          const sstep = fl ? (t.step ? Math.abs(t.step) : sliderStep(t)) || 0.01 : t.step || 1;
          const shownOf = (v) => (fl ? floatDisplay(t, v, i18n.decSep()) : v);
          const r = el('input', 'ui-range', { type: 'range', id, min: t.min, max: t.max, step: sstep, value: val, disabled: ro });
          const out = el('output', 'ui-slider-value', { for: id, text: mixed ? MULTI : shownOf(val) });
          r.addEventListener('input', () => { out.textContent = shownOf(r.value); });
          r.addEventListener('change', () => set(clamp(r.value)));
          wrap.append(r, out);
          return wrap;
        }
        if (t.kind === 'float') {
          const shown = floatText(val, i18n.decSep());
          const stepped = Number.isFinite(t.step) && t.step !== 0;
          const i = el('input', (stepped ? 'ui-input ui-number ui-float' : 'ui-input ui-float') + multiCls, { type: 'text', inputmode: 'decimal', id, value: mixed ? '' : shown, disabled: ro, title: range, placeholder: mixed ? MULTI : false });
          i.addEventListener('change', () => commit(i, i.value, shown));
          if (!stepped) return i;
          const fstep = (dir) => {
            if (ro) return;
            const from = i.value === '' ? (mixed ? Number(val) : 0) : (parsed(i.value) ?? Number(val));
            const to = clamp(String(floatStep(from, dir, t.step, { min: t.min, max: t.max, standard: Number(p.value) || 0 })));
            if (!mixed && to === String(val) && i.value === shown) return;
            set(to);
          };
          const fbox = el('div', 'ui-updown' + (ro ? ' is-disabled' : ''));
          const fup = el('button', 'ui-updown-btn ui-updown-up', { type: 'button', tabindex: '-1', disabled: ro || (!mixed && Number(val) >= t.max), 'aria-label': i18n.t('Erhöhen') });
          const fdown = el('button', 'ui-updown-btn ui-updown-down', { type: 'button', tabindex: '-1', disabled: ro || (!mixed && Number(val) <= t.min), 'aria-label': i18n.t('Verringern') });
          fup.addEventListener('click', () => fstep(1));
          fdown.addEventListener('click', () => fstep(-1));
          i.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp') { e.preventDefault(); fstep(1); } else if (e.key === 'ArrowDown') { e.preventDefault(); fstep(-1); } });
          wheelStep(i, { step: fstep, enabled: () => !ro });
          fbox.append(i, el('span', 'ui-updown-btns', {}, fup, fdown));
          return fbox;
        }
        const box = el('div', 'ui-updown' + (ro ? ' is-disabled' : ''));
        const i = el('input', 'ui-input ui-number' + multiCls, { type: 'text', inputmode: 'numeric', id, value: mixed ? '' : val, disabled: ro, title: range, placeholder: mixed ? MULTI : false });
        const step = (dir) => {
          if (ro) return;
          let to;
          if (big) {
            const cur = intOf(val) ?? 0n;
            const from = i.value === '' ? (mixed ? cur : 0n) : (intOf(i.value) ?? cur);
            to = clamp(String(from + BigInt(dir) * BigInt(Math.max(1, Math.trunc(t.step || 1)))));
          } else {
            const from = i.value === '' ? (mixed ? Number(val) : 0) : (parsed(i.value) ?? Number(val));
            to = clamp(String(from + dir * (t.step || 1)));
          }
          if (!mixed && to === String(val) && i.value === String(val)) return;
          set(to);
        };
        const up = el('button', 'ui-updown-btn ui-updown-up', { type: 'button', tabindex: '-1', disabled: ro || (!mixed && (big ? clampBig(String((intOf(val) ?? 0n) + 1n)) === String(val) : Number(val) >= t.max)), 'aria-label': i18n.t('Erhöhen') });
        const down = el('button', 'ui-updown-btn ui-updown-down', { type: 'button', tabindex: '-1', disabled: ro || (!mixed && (big ? clampBig(String((intOf(val) ?? 0n) - 1n)) === String(val) : Number(val) <= t.min)), 'aria-label': i18n.t('Verringern') });
        up.addEventListener('click', () => step(1));
        down.addEventListener('click', () => step(-1));
        i.addEventListener('change', () => commit(i, i.value, String(val)));
        i.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp') { e.preventDefault(); step(1); } else if (e.key === 'ArrowDown') { e.preventDefault(); step(-1); } });
        wheelStep(i, { step, enabled: () => !ro });
        box.append(i, el('span', 'ui-updown-btns', {}, up, down));
        return box;
      }
      case 'time': {
        const shown = (v) => timeText(t, v, i18n.decSep());
        const range = Number.isFinite(t.min) && Number.isFinite(t.max) ? `${shown(t.min)} … ${shown(t.max)}` : false;
        const i = el('input', 'ui-input ui-time' + multiCls, { type: 'text', id, value: mixed ? '' : shown(val), disabled: ro, placeholder: mixed ? MULTI : timeFormat(t, i18n.decSep()).suffix, title: range });
        i.addEventListener('change', () => {
          const cur = st.values[ref] ?? '';
          let n = parseTime(t, i.value);
          if (n === null) { i.value = mixed ? '' : shown(cur); return; }
          if (Number.isFinite(t.min)) n = Math.max(t.min, n);
          if (Number.isFinite(t.max)) n = Math.min(t.max, n);
          if (mixed || String(n) !== cur) set(String(n));
          else i.value = shown(cur);
        });
        return i;
      }
      case 'date': {
        const dp = createDatePicker(null, { id, value: mixed ? '' : val, noYear: !!t.noYear, disabled: ro, inputClass: 'ui-date', ...(mixed ? { placeholder: MULTI } : {}),
          onChange: (day) => { if (mixed || st.values[ref] !== day) set(day); } });
        return dp.element;
      }
      case 'ip': {
        const v6 = t.version === 'IPv6';
        const i = el('input', 'ui-input ui-ip' + multiCls, { type: 'text', id, value: mixed ? '' : ipText(t, val), disabled: ro, placeholder: mixed ? MULTI : v6 ? '::' : '0.0.0.0', spellcheck: 'false' });
        const invalid = typeMessage(st.model, t) || (v6 ? i18n.t('Ungültige IPv6-Adresse (z. B. 2001:db8::1)') : i18n.t('Ungültige IPv4-Adresse (z. B. 192.168.1.1)'));
        const mark = (msg) => { i.setCustomValidity(msg); if (msg) i.title = msg; else i.removeAttribute('title'); };
        const check = () => mark(i.value.trim() !== '' && ipValue(t, i.value) === null ? invalid : '');
        check();
        i.addEventListener('input', check);
        i.addEventListener('change', () => {
          if (mixed && i.value.trim() === '') { mark(''); return; }
          const v = ipValue(t, i.value);
          if (v === null) { mark(invalid); return; }
          mark('');
          if (mixed || st.values[ref] !== v) set(v);
          else i.value = ipText(t, v);
        });
        return i;
      }
      case 'color': {
        const c = parseColor(val);
        const rgbw = /RGBW/i.test(t.space || '') || c.w !== null;
        const parts = (vals ?? [val]).map(parseColor);
        const mixRgb = mixed && new Set(parts.map((x) => x.rgb.toLowerCase())).size > 1;
        const mixW = mixed && new Set(parts.map((x) => String(x.w ?? 0))).size > 1;
        const w = !rgbw ? null : el('input', 'ui-input ui-color-w' + (mixW ? ' is-multi' : ''), { type: 'text', inputmode: 'numeric', value: mixW ? '' : String(c.w ?? 0), disabled: ro,
          title: i18n.t('Weißanteil (0 … 255)'), 'aria-label': i18n.t('Weißanteil'), placeholder: mixW ? MULTI : false });
        const save = (rgb) => {
          if (orphaned(picker.element, st)) return;
          const wText = w ? w.value.trim() : '';
          const wNum = w && wText !== '' && !Number.isNaN(Number(wText.replace(',', '.'))) ? Math.min(255, Math.max(0, Math.round(Number(wText.replace(',', '.'))))) : null;
          if (mixed) {
            if (!rgb && wNum === null) { if (w && mixW) w.value = ''; return; }
            set((r) => {
              const cur = st.values[r] ?? '';
              const pc = parseColor(cur);
              return colorValue(cur, rgb ?? pc.rgb, w ? (wNum ?? pc.w ?? 0) : null);
            });
            return;
          }
          const cur = st.values[ref] ?? '';
          let n = null;
          if (w) {
            n = Number(w.value.trim().replace(',', '.'));
            if (w.value.trim() === '' || Number.isNaN(n)) n = parseColor(cur).w ?? 0;
            n = Math.min(255, Math.max(0, Math.round(n)));
          }
          const v = colorValue(cur, rgb, n);
          if (v !== cur) set(v);
          else if (w) w.value = String(n);
        };
        const picker = createColorPicker(null, { id, value: c.rgb, empty: mixRgb, disabled: ro, ...(mixRgb ? { placeholder: MULTI } : {}), inputClass: 'ui-color', recent: colorRecent, inputTitle: i18n.t('Farbwert als Hexcode (#RRGGBB)'),
          ariaLabel: i18n.t('Hexcode'), onChange: (hex) => save(hex.toLowerCase()) });
        if (w) w.addEventListener('change', () => save(picker.value ? picker.value.toLowerCase() : null));
        return el('div', 'ui-color-rgbw', {}, picker.element, ...(w ? [w] : []));
      }
      case 'picture': {
        if (!t.ref) return null;
        const img = el('img', `picture picture--${(t.align || 'left').toLowerCase()}`, { alt: '' });
        setImageSrc(img, sourceOf(ctx.config?.api, ctx.S)?.baggage?.(ctx.S.pid, ctx.S.appId, t.ref));
        return img;
      }
      case 'none':
        return null;
      default: {
        if (!mixed && /\n/.test(val)) {
          const lines = String(val).split(/\n/).length;
          const a = el('textarea', 'ui-input ui-text ui-textarea', { id, rows: lines, disabled: ro, spellcheck: 'false' });
          a.value = String(val);
          const fit = () => { const n = a.value.split('\n').length; a.style.height = n > 1 ? `${n * 16 + 8}px` : '24px'; };
          a.wrap = 'off';
          a.style.whiteSpace = 'pre';
          fit();
          a.addEventListener('input', fit);
          a.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
          a.addEventListener('change', () => { if (patternMark(a, t, st)) return; checkText(a, t, ref, st); if (mixed || st.values[ref] !== a.value) set(a.value); });
          checkText(a, t, ref, st);
          return a;
        }
        const i = el('input', 'ui-input ui-text' + multiCls, { type: 'text', id, value: mixed ? '' : val, disabled: ro, placeholder: mixed ? MULTI : false });
        let start = i.value;
        i.addEventListener('focus', () => { start = i.value; });
        if (mixed) i.addEventListener('keydown', (e) => { if (e.key === 'Escape') i.value = ''; });
        i.addEventListener('change', () => {
          if (mixed && i.value === start) return;
          if (patternMark(i, t, st)) return;
          checkText(i, t, ref, st);
          start = i.value;
          if (mixed || st.values[ref] !== i.value) set(i.value);
        });
        i.addEventListener('input', () => patternMark(i, t, st));
        checkText(i, t, ref, st);
        return i;
      }
    }
  }

  function patternMark(ctrl, t, st) {
    const msg = t.pattern ? patternError(t, ctrl.value, st.model, i18n.t('Eingabewert entspricht nicht dem angegebenen Format')) : '';
    ctrl.setCustomValidity(msg);
    if (msg) ctrl.title = msg;
    return !!msg;
  }

  const messageText = (m) => (m === VALIDATION_FAILED || m === VALIDATION_TIMEOUT ? i18n.t(m) : m);
  async function rejectValue(message, st = ctx.S) {
    redrawOf(st);
    await messageBox(messageText(message), { title: i18n.t('Parameter Validation'), kind: 'error' });
  }
  async function rejectOverflow(st) {
    redrawOf(st);
    await messageBox(i18n.t(ALLOCATOR_FULL_MSG, { name: ctx.deviceName?.(st) ?? '' }), { title: i18n.t('Setzen des Parameterwerts fehlgeschlagen'), kind: 'error' });
  }

  const validityKey = (st, v) => [v.id, ...v.refs.map((r) => st.values[r.ref] ?? st.model.params[r.ref]?.value ?? '')].join('\u0001');
  function validityMessage(ref, st = ctx.S) {
    if (!st?.model) return '';
    for (const v of validationsOf(st.model, ref)) {
      const m = st.validity?.get(validityKey(st, v));
      if (m) return messageText(m);
    }
    return '';
  }
  function markInvalid(row, message) {
    const box = row.querySelector(':scope > .param-value');
    if (!box) return;
    row.classList.toggle('is-invalid', !!message);
    const ctrl = box.querySelector(':scope > :is(.ui-input, .ui-select, .ui-updown, .ui-radio-group, .ui-checkbox, .ui-slider, .ui-color-rgbw, .ui-readonly)')
      ?? box.querySelector(':scope > :not(.param-suffix, .param-icon, .param-warning, .param-invalid)');
    if (ctrl) {
      ctrl.classList.toggle('is-invalid', !!message);
      if (message) {
        if (!('validTitle' in ctrl.dataset)) ctrl.dataset.validTitle = ctrl.getAttribute('title') ?? '';
        ctrl.title = message;
        ctrl.setAttribute('aria-invalid', 'true');
      } else if ('validTitle' in ctrl.dataset) {
        if (ctrl.dataset.validTitle) ctrl.title = ctrl.dataset.validTitle; else ctrl.removeAttribute('title');
        delete ctrl.dataset.validTitle;
        ctrl.removeAttribute('aria-invalid');
      }
    }
    let icon = box.querySelector(':scope > .param-invalid');
    if (message && !icon) {
      icon = el('span', 'ui-icon mdi mdi-alert-circle param-invalid', { role: 'img' });
      (ctrl ?? box.lastChild)?.after(icon);
    }
    if (icon && !message) icon.remove();
    else if (icon) { icon.title = message; icon.setAttribute('aria-label', message); }
  }
  function paintValidity() {
    const st = ctx.S;
    if (!st?.model?.validations?.length) return;
    for (const host of ctx.areaHosts?.() ?? [document]) {
      host.querySelectorAll('.param[data-ref]').forEach((row) => {
        const rs = (row.dataset.refs ?? row.dataset.ref).split(' ');
        if (rs.some((r) => validationsOf(st.model, r).length)) markInvalid(row, rs.map((r) => validityMessage(r, st)).find(Boolean) ?? '');
      });
    }
  }
  async function checkValidity(st = ctx.S) {
    if (!st?.model?.validations?.length || !st.model.script) return;
    const todo = st.model.validations.filter((v) => !st.validity?.has(validityKey(st, v)));
    if (!todo.length) return;
    const keys = new Map(todo.map((v) => [v, validityKey(st, v)]));
    const res = await validateStored(st.model, st.values, todo);
    st.validity ??= new Map();
    let invalid = false;
    for (const [v, key] of keys) { const m = res.get(v.id) ?? ''; st.validity.set(key, m); if (m) invalid = true; }
    if (st !== ctx.S) return;
    paintValidity();
    if (invalid || todo.length < st.model.validations.length) ctx.refreshProps?.();
  }

  function tprLive(e, raw, tpr, mode = 'text') {
    if (!tpr) return e;
    e.dataset.tpr = tpr;
    if (mode !== 'text') e.dataset.tprMode = mode;
    ctx.memo.tprRaw.set(e, raw);
    return e;
  }

  let dropTyped = false;
  const focusTarget = createFocusTarget(globalThis.document);
  function redraw() {
    ctx.render(true);
    ctx.refreshProps?.();
  }
  function shownOf(st) {
    const a = st.prj ? ctx.deviceAreas?.(st) : null;
    const upper = !!st.prj && ctx.view === 'device' && !!a?.main;
    return { upper, lower: !upper && !!a?.split };
  }
  function orphaned(el, st) {
    if (el?.isConnected || st === ctx.S) return false;
    const { upper, lower } = shownOf(st);
    return !upper && !lower;
  }
  function redrawOf(st, verwerfen = false) {
    dropTyped = verwerfen;
    try { redrawNow(st); } finally { dropTyped = false; }
    if (verwerfen) focusTarget.apply();
  }
  function redrawNow(st) {
    ctx.syncModel?.(st);
    if (st === ctx.S) { redraw(); return; }
    const { upper, lower } = shownOf(st);
    if (upper || lower) {
      if (ctx.repaintDevice) ctx.repaintDevice(st, upper ? null : 'split');
      else {
        const prev = ctx.S;
        ctx.S = st;
        try { if (upper) ctx.render(true); else ctx.render(true, 'split', 'split'); } finally { ctx.S = prev; }
      }
    }
    ctx.scheduleSave?.(st);
  }
  const onlineUi = createParamOnline(ctx, { redraw: (verwerfen) => { dropTyped = verwerfen === true; try { redraw(); } finally { dropTyped = false; } if (verwerfen === true) focusTarget.apply(); } });

  const paramApply = createParamApply(ctx, { redrawOf, recalc, orphaned, rejectValue, rejectOverflow, paintValidity, validityKey, inputSeq });

  function paramEl(item, inCell) {
    const ref = item.ref;
    const stR = ctx.S;
    const areaR = hlArea;
    const p = ctx.S.model.params[ref];
    if (!p || p.access === 'None') return null;
    const t = ctx.S.model.types[p.type] ?? { kind: 'unknown' };
    if (t.kind === 'raw') return null;
    const id = idPrefix + ref;
    const refs = multi ? refsAt(multi, item) : [ref];
    const valuesList = multi ? multi.pages.map((m) => m.values ?? ctx.S.values) : null;
    const stateList = multi ? multi.pages.map((m) => m.st ?? ctx.S) : null;
    const cross = !!stateList && new Set(stateList).size > 1;
    const group = refs.length > 1 ? summaryOf(ctx.S.values, refs, ctx.S.model, valuesList) : null;
    const vals = refs.length > 1 ? refs.map((r, i) => (valuesList?.[i] ?? ctx.S.values)[r] ?? '') : null;
    const mixed = !!group?.mixed;
    const val = ctx.S.values[ref] ?? '';
    const validated = refs.some((r) => validationsOf(ctx.S.model, r).length > 0);
    const ro = refs.some((r) => ctx.S.model.params[r]?.access === 'Read');
    const locked = !!ctx.S.readonly || !!ctx.S.busy || !!ctx.S.onlineRun;
    const { set, textLinks, undoInfo } = paramApply.forParam({ st: stR, ref, refs, area: areaR, valuesList, stateList, cross, validated, label: () => label, ctrl: () => ctrl });
    sideSetters[areaR === 'split' ? 'split' : 'main'].set(ref, { set: (v) => (mixed || stR.values[ref] !== v ? set(v) : undefined), locked: ro || locked });
    const ctrl = ro && t.kind !== 'picture' && t.kind !== 'none' ? readOnlyEl(t, val, mixed) : controlFor(p, t, ref, id, val, ro || locked, set, mixed, vals, stR);
    const isTextCtrl = t.kind === 'text' && ctrl && /^(INPUT|TEXTAREA)$/.test(ctrl.tagName);
    const live = isTextCtrl && !t.pattern && !validated && !mixed && !cross && refs.every((r) => ctx.S.model.types[ctx.S.model.params[r]?.type]?.kind === 'text');
    if (isTextCtrl && !live) ctrl.addEventListener('input', () => checkText(ctrl, t, ref, stR));
    let pendingRedraw = false;
    let committed = false;
    if (live) {
      ctrl.addEventListener('input', () => {
        committed = false;
        checkText(ctrl, t, ref, stR);
        if (ctx.linkGuard?.has(stR) && stR.textLinkBase?.key !== undoInfo().mergeKey) stR.textLinkBase = { key: undoInfo().mergeKey, values: { ...stR.values } };
        ctx.deviceUndo?.openText(stR, undoInfo());
        const stdOf = () => refs.map((r) => atStandard(stR.model, stR.defaults, r, stR.values[r])).join();
        const stdBefore = stdOf();
        const before = beforeCalc(stR);
        setAll(stR.model, stR.values, refs, ctrl.value);
        const light = stdOf() === stdBefore && !refs.some((r) => textRefsOf(stR.model).has(r));
        if (stR !== ctx.S) { pendingRedraw = true; ctx.scheduleSave?.(stR); }
        else { syncTextControls(ctrl); refreshTexts(light); }
        const fremdFertig = () => { ctx.scheduleSave?.(stR); if (committed) redrawOf(stR); else pendingRedraw = true; };
        const calc = recalc(refs, (changed) => (stR !== ctx.S ? fremdFertig() : changed?.some((r) => !refs.includes(r)) ? redrawOf(stR) : refreshTexts(light)), undefined, stR, before);
        if (stR.model.calcs?.length) ctx.deviceUndo?.track(stR, calc);
      });
    }
    if (isTextCtrl) {
      ctrl.addEventListener('change', () => {
        const nachzeichnen = pendingRedraw;
        pendingRedraw = false;
        committed = true;
        if (live && textLinks()) return;
        ctx.deviceUndo?.closeText(stR);
        ctx.refreshProps?.();
        if (nachzeichnen) redrawOf(stR);
      });
    }
    const focusable = ctrl && (/^(INPUT|TEXTAREA)$/.test(ctrl.tagName) || ctrl.classList?.contains('ui-sel') ? ctrl : ctrl.querySelector?.('input, .ui-sel'));
    const label = fmt(ctx.S.model, ctx.S.values, p.text, p.tpr);

    const cls = ['param', `param--${t.kind}`];
    if (inCell) cls.push('param--cell');
    if (ro) cls.push('is-readonly');
    if (highlightOn(ctx, hlArea) && anyChanged(ctx.S.model, ctx.S.defaults, ctx.S.values, refs, valuesList)) cls.push('is-changed');
    if (t.kind === 'picture' || (t.kind === 'none' && !ctrl)) cls.push('param--static');
    const wrap = el('div', cls.join(' '), {
      'data-ref': ref, 'data-name': p.name, 'data-access': p.access, 'data-indent': item.indent || false,
      title: inCell ? cellTitle(label) : false,
    });
    if (item.indent) wrap.style.setProperty('--indent', item.indent);
    if (item.help) wrap.dataset.help = item.help;
    if (mixed) wrap.dataset.mixed = '1';
    if (refs.length > 1) wrap.dataset.refs = refs.join(' ');

    if (!inCell) {
      const isSel = !!focusable?.classList?.contains('ui-sel');
      const lab = el('label', 'param-label', { for: focusable && focusable.type !== 'radio' && !isSel ? id : false });
      if (isSel) labelSelect(lab, focusable);
      const ic = ctx.iconEl(item.icon, 'param-icon');
      if (ic) lab.append(ic);
      lab.append(tprLive(el('span', 'param-text', { text: label }), p.text, p.tpr));
      wrap.append(lab);
    } else {
      tprLive(wrap, p.text, p.tpr, 'title');
    }
    const valueBox = el('div', 'param-value');
    if (inCell && item.icon) valueBox.append(ctx.iconEl(item.icon, 'param-icon'));
    if (ctrl) valueBox.append(ctrl);
    if (isTextCtrl) checkText(ctrl, t, ref);
    if (t.kind === 'time' && !(inCell && inTable)) valueBox.append(el('span', 'param-suffix param-suffix--format', { text: timeFormat(t, i18n.decSep()).suffix }));
    if (p.suffix) valueBox.append(el('span', 'param-suffix', { text: singleLine(p.suffix) }));
    wrap.append(valueBox);
    if (stR.calcRejected?.has(ref)) ctrl?.classList.add('is-invalid');
    if (validated) markInvalid(wrap, refs.map((r) => validityMessage(r)).find(Boolean) ?? '');
    return wrap;
  }

  function separatorEl(n) {
    if (n.access === 'None') return null;
    const hint = (n.hint || 'text').toLowerCase();
    if (hint === 'horizontalruler') return el('hr', 'separator separator--horizontalruler', { 'data-help': n.help || false });
    const sep = el('div', `separator separator--${hint}`, { 'data-id': n.id, 'data-help': n.help || false });
    const ic = ctx.iconEl(n.icon) ?? (hint === 'information' ? ctx.iconEl('information') : hint === 'error' ? ctx.iconEl('alert-circle') : null);
    if (ic) sep.append(ic);
    const raw = renamedText(ctx.S.model, ctx.S.values, n);
    sep.append(tprLive(el('span', 'separator-text', { text: fmt(ctx.S.model, ctx.S.values, raw, n.tpr) }), raw, n.tpr));
    return sep;
  }

  function buttonEl(n) {
    const online = !!n.online && n.online !== 'None';
    const locked = !!ctx.S.readonly || (!!ctx.S.busy && !online) || !!multi;
    const why = online ? onlineUi.gate(n, locked) : null;
    const st = ctx.S;
    const areaB = hlArea;
    const running = !!ctx.S.onlineRun;
    const b = el('button', 'btn', { type: 'button', 'data-id': n.id, 'data-handler': n.handler, disabled: !!why || locked || running,
      title: why ?? false });
    if (n.handler && !why && !locked && !running) {
      b.addEventListener('click', () => {
        const shown = singleLine(fmt(st.model, st.values, renamedText(st.model, st.values, n), n.tpr)) || n.handler;
        if (online) return onlineUi.run(n, shown, b, st, areaB);
        const label = { key: N_('Aktion „{name}“ ausgeführt'), params: { name: shown } };
        const fail = (e) => { if (st === ctx.S) ctx.setStatus(i18n.t('Funktion „{name}“: {error}', { name: n.handler, error: e?.message ?? String(e) }), true); };
        const exec = async (set) => {
          b.disabled = true;
          let ran;
          const before = beforeCalc(st);
          try { ran = await runEventHandler(st.model, st.values, n, set, activeParamRefs(st.model, st.values)); } finally { b.disabled = false; }
          const { changed, error, errorKey, errorParams } = ran;
          if (error && st === ctx.S) ctx.setStatus(i18n.t('Funktion „{name}“: {error}', { name: n.handler, error: errorKey ? i18n.t(errorKey, errorParams) : error }), true);
          if (!changed.length) return;
          redrawOf(st);
          if (!st.model.calcs?.length) return;
          const more = await runCalculations(st.model, st.values, new Set(changed), set, { before });
          if (more.length) redrawOf(st);
        };
        const plain = () => {
          const h = ctx.deviceUndo?.begin(st, { label, jump: { area: areaB } });
          const job = exec((r, nv) => { h?.touch([r]); setValue(st.model, st.values, r, nv); });
          h?.end(job);
          return job.catch(fail);
        };
        const g = ctx.linkGuard;
        if (!g?.has(st)) return plain();
        return (async () => {
          b.disabled = true;
          let hidden = [];
          let first;
          try {
            const copy = { ...st.values };
            const setCopy = (r, nv) => setValue(st.model, copy, r, nv);
            const before = beforeCalc(st);
            const { changed } = await runEventHandler(st.model, copy, n, setCopy, activeParamRefs(st.model, copy));
            first = changed[0];
            if (changed.length && st.model.calcs?.length) await runCalculations(st.model, copy, new Set(changed), setCopy, { before });
            if (changed.length) hidden = g.hidden(st, copy);
          } catch { hidden = []; } finally { b.disabled = false; }
          if (!hidden.length) return plain();
          if (!(await g.confirm([{ st, hidden }]))) return;
          return g.commit(st, hidden, { label, jump: { kind: 'params', ...(first && { ref: first }), area: areaB } },
            () => exec((r, nv) => setValue(st.model, st.values, r, nv)));
        })().catch(fail);
      });
    }
    const ic = ctx.iconEl(n.icon);
    if (ic) b.append(ic);
    const raw = renamedText(ctx.S.model, ctx.S.values, n);
    if (raw) b.append(tprLive(el('span', '', { text: singleLine(fmt(ctx.S.model, ctx.S.values, raw, n.tpr)) }), raw, n.tpr, 'line'));
    return el('div', 'btn-row', {}, b);
  }

  function itemEl(it, inCell) {
    switch (it.t) {
      case 'p': return paramEl(it, inCell);
      case 'sep': return separatorEl(it);
      case 'btn': return it.access === 'None' ? null : buttonEl(it);
      case 'pb': return it.inline && it.access !== 'None' ? blockEl(it) : null;
      default: return null;
    }
  }

  function blockEl(n) {
    const layout = n.layout === 'Table' || n.layout === 'Grid' ? n.layout : null;
    const wrap = el('section', `block block--${(layout || 'list').toLowerCase()}`, { 'data-id': n.id, 'data-name': n.name });
    if (n.help) wrap.dataset.help = n.help;
    const items = vis(n.children);
    if (!layout) { appendItems(wrap, items); return wrap; }

    const isTable = layout === 'Table';
    const showColHead = isTable && n.cols.some((c) => c.text);
    const showRowHead = isTable && n.rows.some((r) => r.text);

    const cells = [];
    let auto = 0;
    const outerTable = inTable;
    inTable = isTable;
    let built;
    try { built = items.map((it) => [it, itemEl(it, true)]); } finally { inTable = outerTable; }
    for (const [it, node] of built) {
      if (!node) continue;
      let r, c;
      if (it.cell) {
        const [rv, cv] = it.cell.split(',').map((v) => Math.trunc(Number(v)));
        r = Number.isNaN(rv) || rv < 0 ? 1 : rv;
        c = Math.max(1, cv || 1);
        if (n.rows.length) r = Math.min(r, n.rows.length);
        if (n.cols.length) c = Math.min(c, n.cols.length);
      } else {
        r = Math.floor(auto / Math.max(1, n.cols.length)) + 1; c = (auto % Math.max(1, n.cols.length)) + 1; auto++;
      }
      const pic = it.t === 'p' && ctx.S.model.types[ctx.S.model.params[it.ref]?.type]?.kind === 'picture';
      cells.push({ r, c, node, pic });
    }
    const byCell = new Map();
    for (const x of cells) {
      const k = `${x.r},${x.c}`;
      const g = byCell.get(k) ?? byCell.set(k, { r: x.r, c: x.c }).get(k);
      g[x.pic ? 'bg' : 'node'] = x.node;
    }
    cells.splice(0, cells.length, ...byCell.values());
    const used = new Set(cells.map((x) => x.r));
    const rowCount = Math.max(n.rows.length, ...cells.map((x) => x.r), 0);
    const rowMap = {};
    let gr = showColHead ? 2 : 1;
    if (used.has(0)) rowMap[0] = gr++;
    for (let r = 1; r <= rowCount; r++) {
      const def = n.rows[r - 1];
      if (def?.collapse && !used.has(r)) continue;
      rowMap[r] = gr++;
    }

    const grid = el('div', `grid grid--${layout.toLowerCase()}`);
    const colOff = showRowHead ? 1 : 0;
    const widths = n.cols.map((c) => {
      const w = parseFloat(c.width);
      if (!Number.isFinite(w)) return 'auto';
      return /px$/i.test(c.width) ? `${w}px` : `calc(var(${isTable && showRowHead ? '--size-table-base-w' : '--size-grid-base-w'}) * ${w / 100})`;
    });
    if (!widths.length) widths.push('auto');
    const pct = n.cols.map((c) => (/px$/i.test(c.width) ? NaN : parseFloat(c.width)));
    const fitsWidth = isTable && showRowHead && n.cols.length && pct.every(Number.isFinite) && Math.abs(pct.reduce((a, b) => a + b, 0) - 100) < 0.5;
    if (fitsWidth) {
      widths.splice(0, widths.length, ...pct.map((w) => `minmax(0, ${w}fr)`));
      grid.style.width = 'var(--size-grid-base-w)';
    }
    grid.style.gridTemplateColumns = [showRowHead ? 'auto' : null, ...widths].filter(Boolean).join(' ');

    const head = (cls, x, style) => tprLive(el('div', cls, { text: singleLine(fmt(ctx.S.model, ctx.S.values, x.text, x.tpr)), style }), x.text, x.tpr, 'line');
    if (showColHead) n.cols.forEach((c, i) => grid.append(head('grid-colhead', c, `grid-row:1;grid-column:${i + 1 + colOff}`)));
    if (showRowHead) n.rows.forEach((r, i) => { if (rowMap[i + 1]) grid.append(head('grid-rowhead', r, `grid-row:${rowMap[i + 1]};grid-column:1`)); });
    if (isTable && showColHead && showRowHead) grid.append(head('grid-colhead grid-corner', { text: n.text ?? '', tpr: n.tpr }, 'grid-row:1;grid-column:1'));
    const filled = new Set();
    for (const { r, c, node, bg } of cells) {
      if (!rowMap[r]) continue;
      const cell = el('div', node && bg ? 'grid-cell grid-cell--bg' : 'grid-cell', { style: `grid-row:${rowMap[r]};grid-column:${c + colOff}` });
      if (bg) { bg.classList.add('grid-cell-bg'); cell.append(bg); }
      if (node) cell.append(node);
      grid.append(cell);
      filled.add(`${r},${c}`);
    }
    if (isTable) {
      const nCols = Math.max(1, n.cols.length);
      for (const [rs, gRow] of Object.entries(rowMap)) {
        for (let c = 1; c <= nCols; c++) {
          if (filled.has(`${rs},${c}`)) continue;
          grid.append(el('div', 'grid-cell grid-cell--empty', { style: `grid-row:${gRow};grid-column:${c + colOff}` }));
        }
      }
      if (showColHead) grid.style.gridTemplateRows = 'minmax(var(--size-table-head-h), auto)';
    }
    wrap.append(grid);
    return wrap;
  }

  function appendItems(host, items) {
    for (const it of items) {
      const node = itemEl(it, false);
      if (node) host.append(node);
    }
  }

  function beforeCalc(st) { return st.model.calcs?.length ? calcSnapshot(st.model, st.values) : null; }
  async function recalc(refOrRefs, redraw, onSet, state = ctx.S, before = null) {
    const st = state;
    const refs = [].concat(refOrRefs).filter((r) => st.model.params[r]);
    if (!refs.length || !st.model.calcs?.length) return;
    const changed = await runCalculations(st.model, st.values, new Set(refs), (r, nv) => { onSet?.(r); setValue(st.model, st.values, r, nv); }, before ? { before } : {});
    if (changed.length && (st === ctx.S || state !== ctx.S)) redraw(changed);
  }

  function syncTextControls(except) {
    const hosts = ctx.areaHosts?.() ?? [document];
    for (const host of hosts) host.querySelectorAll('.param--text[data-ref]:not([data-mixed])').forEach((row) => {
      const v = ctx.S.values[row.dataset.ref];
      const i = row.querySelector('input.ui-text, textarea.ui-text');
      if (i && i !== except && v !== undefined && i.value !== v) {
        i.value = v;
        const ty = ctx.S.model.types[ctx.S.model.params[row.dataset.ref]?.type];
        if (ty) checkText(i, ty, row.dataset.ref);
      }
    });
  }

  function refreshTexts(light = false) {
    ctx.memo.changed = new Map();
    ctx.paintHighlights();
    const main = ctx.mainShown?.() !== false;
    if (light && main && ctx.splitShown?.() && ctx.S.tab !== 'params') light = false;
    if (main && !light) {
      const tree = $('#tree');
      const top = tree.scrollTop;
      ctx.renderTree();
      tree.scrollTop = top;
      ctx.renderTitle();
    }
    if (ctx.splitShown?.() && !light) ctx.renderTree('split');
    for (const host of ctx.areaHosts?.() ?? [document]) {
      host.querySelectorAll('[data-tpr]').forEach((e) => {
        if (!ctx.memo.tprRaw.has(e)) return;
        const s = fmt(ctx.S.model, ctx.S.values, ctx.memo.tprRaw.get(e), e.dataset.tpr);
        const mode = e.dataset.tprMode;
        if (mode === 'title') { const tt = cellTitle(s); if (tt) e.title = tt; else e.removeAttribute('title'); } else e.textContent = mode === 'line' ? singleLine(s) : s;
      });
    }
    if (!light) ctx.renderTabs();
    ctx.syncAssignNote?.();
    ctx.onDeviceValuesChanged?.(ctx.S);
    if (main && !light && ctx.splitShown?.() && ctx.S.tab !== 'params') ctx.renderMainContent();
    ctx.refreshSplit?.();
    ctx.scheduleSave();
  }

  function pageHelp(area = ctx.activeArea?.() ?? 'main') {
    const V = area === 'split' ? ctx.S.split : ctx.S;
    const lead = multiOf(V, flatPages(ctx.S.pages ?? []))?.[0];
    return (lead ?? findPage(ctx.S.pages ?? [], V.selected.params))?.node.help ?? null;
  }

  const focusKeep = (host) => {
    const a = host.ownerDocument.activeElement;
    if (!a?.id || !host.contains(a) || !(/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.classList?.contains('ui-sel'))) return () => {};
    const { id } = a;
    let sel = null;
    try { sel = [a.selectionStart, a.selectionEnd, a.selectionDirection]; } catch { }
    const textual = (a.tagName === 'INPUT' && a.type === 'text') || a.tagName === 'TEXTAREA';
    const typed = textual && !dropTyped && a.value !== a.defaultValue ? { text: a.value, shown: a.defaultValue } : null;
    return () => {
      const n = host.querySelector(`[id="${id.replace(/(["\\])/g, '\\$1')}"]`);
      if (!n || n.disabled || host.ownerDocument.activeElement === n) return;
      if (typed && n.tagName === a.tagName && n.type === a.type && n.defaultValue === typed.shown) n.value = typed.text;
      n.focus({ preventScroll: true });
      try { if (sel && sel[0] != null) n.setSelectionRange(sel[0], sel[1], sel[2] ?? undefined); } catch { }
    };
  };

  function renderParamsContent(host = $('#content'), area = 'main') {
    focusTarget.watch(host);
    const restoreFocus = focusKeep(host);
    try { renderParamsContentInner(host, area); } finally { restoreFocus(); }
  }

  function singlePage(V) {
    let page = findPage(ctx.S.pages ?? [], V.selected.params);
    if (page?.kind === 'ch' && page.children.length) page = page.children.find(ctx.hasOwnContent) ?? page.children[0];
    return page ? [page] : [];
  }
  function crossMembers(states, pages) {
    if (!pages.length) return null;
    const lead = states[0];
    const trees = new Map(states.map((st) => [st, st === lead ? (ctx.S.pages ?? []) : buildPages(st.model, st.values)]));
    const out = [];
    for (const p of pages) for (const st of states) {
      const own = st === lead ? p : findPage(trees.get(st), p.id);
      out.push(own ? { ...own, st, values: st.values } : { id: p.id, kind: 'p', node: { children: [] }, children: [], st, values: st.values });
    }
    return out;
  }

  function renderParamsContentInner(host, area) {
    sideSetters[area === 'split' ? 'split' : 'main'].clear();
    const V = area === 'split' ? ctx.S.split : ctx.S;
    if (area === 'split') {
      V.selected.params ??= ctx.S.selected.params;
      if (!findPage(ctx.S.pages ?? [], V.selected.params)) {
        const flat = [];
        (function walk(list) { for (const p of list) { flat.push(p); walk(p.children); } })(ctx.S.pages ?? []);
        V.selected.params = (flat.find(ctx.hasOwnContent) ?? flat[0])?.id ?? null;
      }
    }
    const sel = normalizeMulti(V, flatPages(ctx.S.pages ?? []));
    const devs = area === 'main' ? ctx.multiDevices?.() : null;
    if (devs?.mismatch) {
      host.replaceChildren(el('article', 'page', {}, el('p', 'empty multi-device-hint', { text: i18n.t('Die gewählten Geräte haben unterschiedliche Applikationen – die Parameter lassen sich nur bei identischer Applikation gemeinsam bearbeiten.') })));
      return;
    }
    const crossPages = devs?.states?.length > 1 ? crossMembers(devs.states, sel ?? singlePage(V)) : null;
    const match = crossPages ? matchRows(ctx.S.model, ctx.S.values, crossPages) : sel ? matchRows(ctx.S.model, ctx.S.values, sel) : null;
    if (match) {
      const lead = match.lead;
      if (V.helpPage !== lead.id) { V.helpPage = lead.id; if (lead.node.help) V.help = lead.node.help; }
      const art = el('article', 'page page--multi', { 'data-id': lead.id });
      const body = el('div', 'page-body');
      idPrefix = area === 'split' ? 's_' : 'p_';
      hlArea = area;
      multi = match;
      try { if (!match.empty) appendItems(body, vis(lead.node.children)); } finally { idPrefix = 'p_'; hlArea = 'main'; multi = null; }
      art.append(body);
      host.replaceChildren(art);
      checkValidity();
      return;
    }
    let page = findPage(ctx.S.pages ?? [], V.selected.params);
    if (page?.kind === 'ch' && page.children.length) { page = page.children.find(ctx.hasOwnContent) ?? page.children[0]; V.selected.params = page.id; }
    if (!page) return host.replaceChildren(el('p', 'empty', { text: i18n.t('Keine Parameterseite.') }));
    if (V.helpPage !== page.id) { V.helpPage = page.id; if (page.node.help) V.help = page.node.help; }
    const art = el('article', 'page', { 'data-id': page.id, 'data-name': page.node.name });
    if (page.node.help) art.dataset.help = page.node.help;
    const body = el('div', 'page-body');
    idPrefix = area === 'split' ? 's_' : 'p_';
    hlArea = area;
    try { appendItems(body, ctx.visible(page.node.children)); } finally { idPrefix = 'p_'; hlArea = 'main'; }
    art.append(body);
    host.replaceChildren(art);
    checkValidity();
  }

  return { validityMessage, sideSetter, checkValidity, controlFor, paramEl, separatorEl, buttonEl, itemEl, blockEl, appendItems, recalc, refreshTexts, pageHelp, renderParamsContent, destroyParamPage: () => focusTarget.destroy() };
}
