import en from '../i18n/en/virtual.js';
import { format, DICTS } from '../bridge/editor-core.mjs';

const EN = { ...DICTS.en, ...en };
export const enText = (text, params = null) => format(Object.hasOwn(EN, text) && EN[text] ? EN[text] : text, params);

export const enEntry = (entry) => (entry?.text ? enText(entry.text, entry.params ?? null) : String(entry?.msg ?? ''));

export const enMessage = (e) => (e?.text ? enText(e.text, e.params ?? null) : String(e?.message ?? e));

export function enErrorLine(error) {
  const msg = enEntry(error);
  return error.path ? `${error.path}: ${msg}` : msg;
}
