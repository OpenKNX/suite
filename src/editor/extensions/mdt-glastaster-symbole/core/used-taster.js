import { SLOT_FIRST, SLOT_LAST, symbolCell } from './used.js';

export const KEYS = 4;
export const PAIR_PARAMS = ['EingangType_0_1', 'EingangType_2_3'];
export const ICON_PARAMS = ['FunctionIconsZero_0', 'FunctionIconsOne_0', 'FunctionIconsTwo_0', 'FunctionIconsThree_0'];
const TEXT_PARAM = 'FunctionDescriptionString[0-13]_0';
const CHOICE_PARAM = 'FunctionDescription_0';
const CHOICE_TEXT_ENTRY = 4;

const GROUPED_MODULES = ['MD-1_M-1', 'MD-1_M-2'];
const SINGLE_MODULES = ['MD-2_M-3', 'MD-2_M-4', 'MD-2_M-5', 'MD-2_M-6'];

const moduleOfRef = (ref) => /_(MD-\d+_M-\d+)(?=_|$)/.exec(String(ref ?? ''))?.[1] ?? '';

export const available = (applicationId) => /_A-009[89](?![0-9A-F])/i.test(String(applicationId ?? ''));

export function buildModel(rows) {
  const by = new Map();
  for (const r of rows ?? []) {
    if (!r || r.active === false) continue;
    const key = `${moduleOfRef(r.ref)}|${r.name}`;
    const have = by.get(key);
    if (!have || (have.hidden && !r.hidden)) by.set(key, r);
  }
  const found = (rows ?? []).some((r) => r && PAIR_PARAMS.includes(r.name) && !moduleOfRef(r.ref));
  if (!found) return { found: false, groups: [] };

  const labelOf = (module) => {
    const choice = by.get(`${module}|${CHOICE_PARAM}`);
    const value = choice ? Number(choice.value) : CHOICE_TEXT_ENTRY;
    if (value === 0) return { kind: 'choice', value };
    if (value !== CHOICE_TEXT_ENTRY) return { kind: 'text', text: String(choice.type?.enum?.find((e) => e.value === String(choice.value))?.text ?? '').trim() };
    const text = by.get(`${module}|${TEXT_PARAM}`);
    if (text) return { kind: 'text', text: String(text.value ?? '').trim() };
    return choice ? { kind: 'choice', value } : { kind: 'none' };
  };
  const cellOf = (module, name) => {
    const row = by.get(`${module}|${name}`);
    const cell = symbolCell(row);
    return cell.kind === 'symbol' ? { ...cell, ref: row.ref } : cell;
  };
  const keys = Array.from({ length: KEYS }, (_, k) => {
    const j = Math.floor(k / 2);
    const v = by.get(`|${PAIR_PARAMS[j]}`)?.value;
    const pair = v === '1' ? 'grouped' : v === '2' ? 'single' : 'off';
    const module = pair === 'grouped' ? GROUPED_MODULES[j] : pair === 'single' ? SINGLE_MODULES[k] : null;
    return {
      k, pair,
      label: module ? labelOf(module) : { kind: 'none' },
      cells: ICON_PARAMS.map((name) => (module ? cellOf(module, name) : { kind: 'inactive' })),
    };
  });
  return { found, groups: [{ level: null, keys }] };
}

export async function readModel(params, onStep = () => {}) {
  onStep(0, 2);
  const symbols = (await params.list({ names: [...ICON_PARAMS, TEXT_PARAM, CHOICE_PARAM], activeOnly: true })) ?? [];
  onStep(1, 2);
  const pairs = (await params.list({ names: PAIR_PARAMS })) ?? [];
  onStep(2, 2);
  return buildModel([...symbols, ...pairs]);
}

export async function writeSymbol(params, ref, slot, label) {
  if (!Number.isInteger(slot) || slot < SLOT_FIRST || slot > SLOT_LAST || !ref) throw Object.assign(new Error('slot'), { code: 'invalid' });
  return params.set({ refs: { [ref]: String(slot) } }, label ? { label } : undefined);
}
