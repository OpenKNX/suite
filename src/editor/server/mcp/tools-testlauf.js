import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { fitPage } from '../../../shared/server/mcp/paging.js';
import { TestRunError } from '../knxip/test-runs.js';
import { ToolError } from './ids.js';
import { PROJECT_PROP, NOTE, enT, cut } from './common.js';
import { BUS_SOURCE } from './tools-zustand.js';
import { CHECK_FIRST } from './tools-bus.js';
import { valueOut } from './bus-values.js';
import { testAccess } from './tools-tests.js';

export const TESTLAUF_DEFS = [
  {
    name: 'editor_test_run',
    label: N_('Führt einen Test auf dem echten Bus aus; dabei können Aktoren schalten.'),
    title: 'Run a test',
    description: `Runs one test of the test tool on the real bus: its "send" elements write to group addresses and actuators react. Look at the elements with editor_test_get first. Returns a job_id at once; follow it with editor_job_get, stop with editor_job_cancel. One run per project. ${CHECK_FIRST} ${NOTE}`,
    inputSchema: schema({
      project: PROJECT_PROP,
      test: { type: 'string', minLength: 1, maxLength: 200, description: 'Test name or id from editor_test_list.' },
    }, ['project', 'test']),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    queue: 'bus',
  },
];

export function testlaufTools(ctx, { testRuns = null } = {}) {
  const { projects, projectOf, projectRef, jobs } = ctx;
  const { find, load } = testAccess(projects);

  function viewOf(runs, job, args) {
    const row = projectOf(job.project);
    const run = runs.get(job.id);
    const base = { job_id: job.id, kind: 'test_run', project: projectRef(row), test: job.test };
    if (!run) return { ...base, state: 'gone' };
    const state = run.state === 'running' ? 'running' : run.state === 'stopped' ? 'cancelled' : run.error ? 'error' : 'done';
    const failed = run.steps.filter((s) => s.state === 'failed').length;
    const elements = run.steps.map((s, i) => {
      const step = job.steps[i];
      return {
        element: i + 1, kind: step?.kind, ...(step?.name && { name: step.name }), state: s.state, ...(s.reason && { reason: s.reason.code }),
        ...(s.value && { received: { value: null, ...valueOut(step?.dpt, s.value.data), ...(s.value.time && { time: s.value.time }) } }),
      };
    });
    return fitPage(elements, args, (pg) => ({
      ...base, state, ...(state === 'done' && { passed: run.state === 'done' && !failed }), failed_elements: failed,
      ...(run.error && { error: { code: String(run.error.code), message: cut(run.error.message) } }),
      elements: pg.items, total: pg.total, next_cursor: pg.next_cursor,
    }), { source: BUS_SOURCE });
  }

  return {
    handlers: {
      editor_test_run(args) {
        const row = projectOf(args.project);
        const runs = testRuns?.();
        if (!runs) throw new ToolError('Running tests is not available here.');
        const t = find(row.id, args.test);
        const test = load(row.id, t.id);
        if (!test?.steps.length) throw new ToolError('The test has no elements.');
        let run;
        try { run = runs.start({ project: row.id, steps: test.steps, t: enT }); } catch (e) {
          if (e instanceof TestRunError) throw new ToolError(e.message, { failed: e.status >= 500 });
          throw e;
        }
        const job = {
          id: run.id, kind: 'test_run', project: row.id, steps: test.steps, test: { folder: t.folder, name: t.name, id: t.id },
          running: () => runs.get(run.id)?.state === 'running',
          stop: () => runs.cancel(run.id),
          view: (a) => viewOf(runs, job, a),
          cancel() { projectOf(job.project); runs.cancel(job.id); return viewOf(runs, job, {}); },
        };
        jobs.add(job);
        return viewOf(runs, job, {});
      },
    },
    sources: { editor_test_run: BUS_SOURCE },
  };
}
