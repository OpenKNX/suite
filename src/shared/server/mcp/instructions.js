import fs from 'node:fs';
import { writeFileAtomicDurable } from '../durable-write.js';

export const INSTRUCTION_PARTS = Object.freeze(['base', 'additional']);
export const INSTRUCTIONS_MAX = 20000;
export const INSTRUCTIONS_PREVIOUS = 10;

export class InstructionsError extends Error {
  constructor(code, status) {
    super(`mcp instructions: ${code}`);
    this.name = 'InstructionsError';
    this.code = code;
    this.status = status;
  }
}

export const normalizeInstructions = (text) => String(text)
  .replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, '\n')
  .replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f]/g, '');

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const valid = (v) => isObject(v) && v.version === 1 && typeof v.text === 'string' && Number.isSafeInteger(v.revision) && v.revision >= 0 && Array.isArray(v.previous);
const EMPTY = () => ({ text: '', revision: 0, updated_at: null, updated_by: null, previous: [] });

export function createInstructions({ file = null, bak = null, rename = null, now = () => Date.now(), log = () => {} } = {}) {
  const listeners = new Set();

  const readOne = (f) => {
    if (!f) return { missing: true };
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch (e) { return e?.code === 'ENOENT' ? { missing: true } : { bad: true }; }
    try { const v = JSON.parse(text); return valid(v) ? { value: v } : { bad: true }; } catch { return { bad: true }; }
  };
  function load() {
    const main = readOne(file);
    if (main.value) return { data: main.value, mainUsable: true };
    const spare = readOne(bak);
    if (spare.value) return { data: spare.value };
    return { data: null, broken: Boolean(main.bad || spare.bad) };
  }
  const stateOf = (data) => {
    if (!data) return EMPTY();
    const { text, revision, updated_at = null, updated_by = null, previous } = data;
    return structuredClone({ text, revision, updated_at, updated_by, previous });
  };
  const get = () => stateOf(load().data);

  function set({ text, revision, by } = {}) {
    if (typeof text !== 'string' || !Number.isSafeInteger(revision)) throw new InstructionsError('invalid', 400);
    const next = normalizeInstructions(text);
    if (next.length > INSTRUCTIONS_MAX) throw new InstructionsError('tooLong', 400);
    const state = load();
    const current = stateOf(state.data);
    if (revision !== current.revision) throw new InstructionsError('conflict', 409);
    if (next === current.text) return current;
    if (!file) throw new InstructionsError('unsaved', 409);
    const { previous, ...before } = current;
    const data = {
      version: 1,
      text: next,
      revision: current.revision + 1,
      updated_at: new Date(now()).toISOString(),
      updated_by: { kind: by?.kind === 'token' ? 'token' : 'user', name: String(by?.name ?? '').slice(0, 60) },
      previous: (current.revision ? [{ text: before.text, updated_at: before.updated_at, updated_by: before.updated_by }, ...previous] : previous).slice(0, INSTRUCTIONS_PREVIOUS),
    };
    const content = `${JSON.stringify(data, null, 2)}\n`;
    const opts = rename ? { rename } : {};
    try {
      if (state.broken) {
        const stamp = new Date(now()).toISOString().replace(/[:.]/g, '-');
        for (const f of [file, bak]) if (f && fs.existsSync(f)) fs.renameSync(f, `${f}.damaged-${stamp}`);
      }
      writeFileAtomicDurable(file, content, { ...opts, backup: state.mainUsable ? bak : null });
    } catch (e) {
      log(`Warning: mcp instructions: could not save: ${e?.code ?? e?.message ?? e}`);
      throw new InstructionsError('unsaved', 409);
    }
    if (bak) { try { writeFileAtomicDurable(bak, content, opts); } catch (e) { log(`Warning: mcp instructions: could not update backup: ${e?.code ?? e?.message ?? e}`); } }
    const result = stateOf(data);
    for (const fn of listeners) { try { fn(result); } catch (e) { log(`Warning: mcp instructions: ${e?.message ?? e}`); } }
    return result;
  }

  return { get, set, on(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
}
