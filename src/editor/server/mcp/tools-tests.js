import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { PAGING_PROPS, fitPage } from '../../../shared/server/mcp/paging.js';
import { TESTSUITE_ADDIN_ID, TESTS_ENTRY, LEGACY_SUITE_ENTRY, testEntryName, parseSuite, parseTest, emptySuite, pauseMs } from '../../core/testsuite.js';
import { gaStyleOf } from '../../../shared/core/group-addresses.js';
import { ToolError, gaEntries, dptOut } from './ids.js';
import { PROJECT_PROP, SEARCH_PROP, NOTE, has, cut } from './common.js';
import { valueOut, sceneOut } from './bus-values.js';

export const TEST_DEFS = [
  {
    name: 'editor_test_list',
    label: N_('Listet die Tests eines Projekts mit dem Stand des letzten Laufs auf.'),
    title: 'List tests',
    description: `The tests of the test tool of a project: folder, name, number of elements and the state of the last run if that run is still known (only the latest run of a project is kept in memory). Filter with search (folder or name). Paged (limit, cursor → next_cursor, total). Use editor_test_get for the elements. ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, search: SEARCH_PROP, ...PAGING_PROPS }, ['project']),
  },
  {
    name: 'editor_test_get',
    label: N_('Zeigt einen Test mit seinen Schritten und dem Ergebnis des letzten Laufs.'),
    title: 'Test elements and result',
    description: `One test with its elements (send, check, read, pause) and, if the last run of the project was this test, the result of each element (state, reason, received value). Nothing is started or sent. test is the name or id from editor_test_list. Paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ project: PROJECT_PROP, test: { type: 'string', minLength: 1, maxLength: 200, description: 'Test name or id.' }, ...PAGING_PROPS }, ['project', 'test']),
  },
];

export function testAccess(projects) {
  const entry = (prj, name) => projects.getAddinData(prj, TESTSUITE_ADDIN_ID, name);
  function suiteOf(prj) {
    const bytes = entry(prj, TESTS_ENTRY) ?? entry(prj, LEGACY_SUITE_ENTRY);
    const suite = bytes === null ? emptySuite() : parseSuite(bytes);
    if (!suite) throw new ToolError('The tests of this project cannot be read.', { failed: true });
    return suite;
  }
  const list = (prj) => suiteOf(prj).folders.flatMap((f) => f.tests.map((t) => ({ folder: f.name ?? '', name: t.name ?? '', id: t.id })));
  const load = (prj, id) => { const bytes = entry(prj, testEntryName(id)); return bytes === null ? null : parseTest(bytes, id); };
  function find(prj, text) {
    const all = list(prj);
    const s = text.trim();
    let hits = all.filter((t) => t.id === s);
    if (!hits.length) hits = all.filter((t) => t.name === s);
    if (!hits.length) hits = all.filter((t) => t.name.toLowerCase() === s.toLowerCase());
    if (hits.length > 1) throw new ToolError(`Test ${JSON.stringify(s)} is ambiguous (${hits.length} tests with this name); candidates: ${hits.slice(0, 20).map((t) => `${JSON.stringify(`${t.folder} / ${t.name}`)} (id ${t.id})`).join(', ')}. Use the id.`, { untrusted: true });
    if (!hits.length) throw new ToolError(`Test ${JSON.stringify(s)} not found. Use editor_test_list.`);
    return hits[0];
  }
  return { list, find, load };
}

export function testTools(ctx, { testRuns = null } = {}) {
  const { projectOf, projectRef, readProject, projects } = ctx;
  const { list: testsOf, find, load: testOf } = testAccess(projects);
  const latest = (prj) => testRuns?.()?.latest(prj) ?? null;
  const runOf = (run, test) => (run && test && test.steps.length && run.steps.length === test.steps.length && run.steps.every((s, i) => s.id === test.steps[i].id) ? run : null);
  const runOut = (run) => ({ state: run.state, started: run.startedAt, ended: run.endedAt, ...(run.error && { error: cut(run.error.message) }) });

  const handlers = {
    editor_test_list(args) {
      const row = projectOf(args.project);
      const q = args.search?.trim().toLowerCase();
      let list = testsOf(row.id);
      if (q) list = list.filter((t) => [t.folder, t.name].some((x) => has(x, q)));
      const run = latest(row.id);
      return fitPage(list, args, (pg) => ({
        project: projectRef(row),
        tests: pg.items.map((t) => {
          const test = testOf(row.id, t.id);
          const hit = runOf(run, test);
          return { folder: t.folder, name: t.name, id: t.id, elements: test?.steps.length ?? 0, last_run: hit ? runOut(hit) : null };
        }),
        total: pg.total, next_cursor: pg.next_cursor,
      }));
    },

    editor_test_get(args) {
      const row = projectOf(args.project);
      const t = find(row.id, args.test);
      const stored = testOf(row.id, t.id);
      const test = stored ? { ...stored, steps: projects.bindTestSteps(row.id, stored.steps) } : { steps: [] };
      const run = runOf(latest(row.id), test);
      const p = readProject(row);
      const style = gaStyleOf(p.groupAddresses);
      const gas = new Map(gaEntries(p.groupAddresses).map((e) => [e.number, e]));
      const textOf = (n) => gas.get(n)?.text ?? (style === 'Free' ? String(n) : style === 'TwoLevel' ? `${n >> 11}/${n & 2047}` : `${n >> 11}/${(n >> 8) & 7}/${n & 255}`);
      const received = (dpt, v) => ({ value: null, ...valueOut(dpt, v.data), raw: v.data.map((x) => x.toString(16).padStart(2, '0')).join(' '), ...(v.time && { time: v.time }), ...(v.beforeSend && { before_send: true }) });
      const stepOut = (step, i) => {
        const r = run?.steps[i];
        const ga = Number.isInteger(step.ga) ? { address: textOf(step.ga), ...(step.gaLost ? { group_address_deleted: true } : { group_address_name: gas.get(step.ga)?.name ?? '' }) } : {};
        return {
          element: i + 1, kind: step.kind, ...(step.name && { name: step.name }), ...ga, ...(step.dpt && { dpt: dptOut(step.dpt) }), ...(step.cond && { condition: step.cond }),
          ...(step.input && { input: 'value' in step.input ? { ...step.input, value: sceneOut(step.dpt, step.input.value) } : step.input }), ...(step.from !== undefined && { from: step.from, to: step.to }), ...(step.wait !== undefined && { wait: step.wait, timeout_ms: step.timeoutMs }),
          ...(step.kind === 'pause' && { pause_ms: pauseMs(step) }), ...(step.suspended === true && { suspended: true }), ...(step.mayFail === true && { may_fail: true }),
          ...(r && { result: { state: r.state, ...(r.reason && { reason: r.reason.code }), ...(r.value && { received: received(step.dpt, r.value) }) } }),
        };
      };
      const steps = test.steps.map(stepOut);
      return fitPage(steps, args, (pg) => ({
        project: projectRef(row), test: { folder: t.folder, name: t.name, id: t.id }, last_run: run ? runOut(run) : null, elements: pg.items, total: pg.total, next_cursor: pg.next_cursor,
      }));
    },
  };
  return { handlers };
}
