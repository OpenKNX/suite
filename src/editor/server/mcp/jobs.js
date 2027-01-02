import { N_ } from '../../../shared/core/i18n.js';
import { schema } from '../../../shared/server/mcp/args.js';
import { PAGING_PROPS } from '../../../shared/server/mcp/paging.js';
import { ToolError } from './ids.js';
import { NOTE } from './common.js';
import { BUS_SOURCE } from './tools-zustand.js';
import { tokenOf } from './lease.js';

const JOBS_MAX = 20;
const JOB_PROP = { type: 'string', minLength: 1, maxLength: 64, description: 'job_id returned by the tool that started the job.' };

export function createJobs({ busJobs = null } = {}) {
  const jobs = new Map();
  return {
    add(job) {
      job.tokenId = tokenOf()?.id ?? null;
      jobs.set(job.id, job);
      busJobs?.add(job.id, { project: job.project, tokenId: job.tokenId, kind: job.kind, running: () => job.running(), stop: () => job.stop?.() });
      for (const [id, j] of jobs) { if (jobs.size <= JOBS_MAX) break; if (id !== job.id && !j.running()) jobs.delete(id); }
    },
    get(id) {
      const job = jobs.get(id);
      if (!job || job.tokenId !== (tokenOf()?.id ?? null)) throw new ToolError(`Job ${JSON.stringify(id)} not found (only jobs started over MCP, kept for a limited time).`);
      return job;
    },
    lockProject(prj) {
      for (const job of jobs.values()) if (job.project === prj && job.running()) { try { job.stop?.(); } catch (e) { console.warn(`MCP: Vorgang ${job.id} ließ sich nach dem Sperren des Projekts nicht beenden (${e?.message ?? e}).`); } }
    },
    anyRunning: () => [...jobs.values()].some((j) => j.running()),
    revoke(tokenId) {
      for (const job of jobs.values()) if (job.tokenId === tokenId && job.running()) { try { job.stop?.(); } catch (e) { console.warn(`MCP: Vorgang ${job.id} ließ sich nach dem Widerruf des Tokens nicht beenden (${e?.message ?? e}).`); } }
    },
  };
}

export const JOB_DEFS = [
  {
    name: 'editor_job_get',
    label: N_('Zeigt Stand und Ergebnis eines vom Assistenten gestarteten Vorgangs.'),
    title: 'State of a job',
    description: `State, progress and result of a job started over MCP (line scan, device information, blinking, test run, programming, unloading, online button). State: queued, running, waiting_for_confirmation (see question; answer with editor_job_answer), done, error, cancelled, gone. Lists are paged (limit, cursor → next_cursor, total). ${NOTE}`,
    inputSchema: schema({ job_id: JOB_PROP, ...PAGING_PROPS }, ['job_id']),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    queue: 'none',
  },
  {
    name: 'editor_job_cancel',
    label: N_('Bricht einen vom Assistenten gestarteten Vorgang ab.'),
    title: 'Cancel a job',
    description: 'Cancels a running job that was started over MCP and returns its state. Blinking restores the previous programming mode. Cancelling a download that already changed the device can leave it unloaded: ask the user first. An online button gets the cancel request and is stopped after a few seconds; what it changed on the device stays.',
    inputSchema: schema({ job_id: JOB_PROP }, ['job_id']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    queue: 'none',
  },
  {
    name: 'editor_job_answer',
    label: N_('Beantwortet eine Rückfrage beim Programmieren.'),
    title: 'Answer the question of a job',
    description: 'Answers the question of a programming job in state waiting_for_confirmation. answer is one of question.answers of editor_job_get. Show the question to the user and answer as the user decides.',
    inputSchema: schema({ job_id: JOB_PROP, answer: { type: 'string', minLength: 1, maxLength: 40, description: 'One of question.answers.' } }, ['job_id', 'answer']),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    queue: 'none',
  },
];

export function jobTools({ jobs }) {
  return {
    handlers: {
      editor_job_get: (args) => jobs.get(args.job_id).view(args),
      async editor_job_cancel(args) { return jobs.get(args.job_id).cancel(); },
      editor_job_answer(args) {
        const job = jobs.get(args.job_id);
        if (!job.answer) throw new ToolError('This job does not ask questions.');
        return job.answer(args.answer);
      },
    },
    sources: Object.fromEntries(JOB_DEFS.map((d) => [d.name, BUS_SOURCE])),
  };
}
