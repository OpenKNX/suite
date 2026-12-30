import { TESTSUITE_ADDIN_ID, TEST_ENTRY_PREFIX, PINS_ENTRY, FORMAT_VERSION, gaIndex, parseEntry, parseTest, serializeEntry, applyPins, adoptRefs, bindStep, pinSteps } from '../../../core/testsuite.js';
import { StoreError } from './base.js';
import { late } from './ctx.js';

const NO_ROOM = new Set(['addinConflict', 'tooLarge', 'tooMany', 'appTooLarge']);

export function createTestsuiteGa(ctx) {
  const { listAddinData, getAddinData, batchAddinData, getGroupAddresses } = late(ctx, 'listAddinData', 'getAddinData', 'batchAddinData', 'getGroupAddresses');

  function pinsOf(prj) {
    const bytes = getAddinData(prj, TESTSUITE_ADDIN_ID, PINS_ENTRY);
    if (bytes === null) return { entry: null, readable: true };
    const entry = parseEntry(bytes);
    const ok = !!entry && typeof entry === 'object' && !Array.isArray(entry);
    return { entry: ok ? entry : null, readable: ok };
  }

  function pinTestsuiteGas(prj) {
    const names = listAddinData(prj, TESTSUITE_ADDIN_ID).map((e) => e.name).filter((n) => n.startsWith(TEST_ENTRY_PREFIX));
    if (!names.length) return;
    const { entry, readable } = pinsOf(prj);
    if (!readable) return;
    const index = gaIndex(getGroupAddresses(prj));
    const before = entry?.pins ?? {};
    let pins = before;
    for (const name of names) {
      const bytes = getAddinData(prj, TESTSUITE_ADDIN_ID, name);
      const test = bytes === null ? null : parseTest(bytes, name.slice(TEST_ENTRY_PREFIX.length));
      if (test) pins = pinSteps(pins, test.steps, index);
    }
    if (pins === before) return;
    const data = serializeEntry({ ...entry, version: entry?.version ?? FORMAT_VERSION, pins });
    try {
      ctx.historyExit(() => batchAddinData(prj, TESTSUITE_ADDIN_ID, [{ name: PINS_ENTRY, data }]));
    } catch (e) {
      if (!(e instanceof StoreError && NO_ROOM.has(e.extra?.code))) throw e;
      console.warn(`Testtool: Bezüge der Gruppenadressen nicht gemerkt (${e.extra.code})`);
    }
  }

  function bindTestSteps(prj, steps) {
    const index = gaIndex(getGroupAddresses(prj));
    const pinned = steps.some((s) => s.gaRef === undefined || s.gaRef === null) ? applyPins(steps, pinsOf(prj).entry?.pins) : steps;
    return adoptRefs({ steps: pinned }, index).steps.map((s) => bindStep(s, index));
  }

  return { pinTestsuiteGas, bindTestSteps };
}
