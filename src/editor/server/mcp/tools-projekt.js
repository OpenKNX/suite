import { schema } from '../../../shared/server/mcp/args.js';
import { N_ } from '../../../shared/core/i18n.js';
import {
  TESTSUITE_ADDIN_ID, TESTS_ENTRY, LEGACY_SUITE_ENTRY, testEntryName, parseSuite, parseTest, serializeEntry, entryFits, emptySuite, emptyTest, addFolder, renameFolder, addTest, renameTest,
  newStep, newId, validateStep, insertSteps, STEPS_MAX,
  gaIndex,
} from '../../core/testsuite.js';
import { TAG_DEFAULT_COLOR } from '../../../shared/core/project-tags.js';
import { dptInfo } from '../../../shared/core/dpt-spec.js';
import { dptCodable } from '../../core/dpt-codec.js';
import { ToolError, gaEntries, resolveGa } from './ids.js';
import { dptFit, dptId } from './dpt-fit.js';
import { parseValue } from './bus-values.js';
import { PROJECT_PROP } from './common.js';
import { mutationKit, writeTool, items, listProp } from './tools-aufbau-kit.js';

const ELEMENTS_MAX = 200;
const q = (s) => JSON.stringify(String(s ?? '').slice(0, 120));
const text = (description, max = 200, min = 0) => ({ type: 'string', minLength: min, maxLength: max, description });
const DATE = { ...text('Date (YYYY-MM-DD) or empty.', 40) };

const free = ({ properties, required = [], ...def }) => ({
  ...def,
  inputSchema: schema(properties, required),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
});

const ELEMENT_PROPS = {
  kind: { type: 'string', pattern: '^(send|check|read|pause)$', description: 'send, check, read or pause.' },
  name: text('Own name of the element.'),
  group_address: text('Group address for send, check and read: "1/2/3", "1/515" or "2563".', 40),
  dpt: text('Datapoint type (default: that of the group address); another one must have the same length.', 40),
  value: text('Value to send or to expect (check with condition eq), written as for diagnose_groupmonitor_write.', 200),
  condition: { type: 'string', pattern: '^(eq|range|any)$', description: 'check: eq, range or any.' },
  from: text('check range: lower limit.', 40), to: text('check range: upper limit.', 40),
  wait: { type: 'boolean', description: 'check, read: wait for the answer.' },
  timeout_ms: { type: 'integer', minimum: 0, maximum: 3600000, description: 'Waiting time in ms.' },
  may_fail: { type: 'boolean', description: 'The run continues if this element fails.' },
  pause_ms: { type: 'integer', minimum: 0, maximum: 3600000, description: 'pause: duration in ms.' },
  suspended: { type: 'boolean', description: 'Skip the element in runs.' },
};

export const PROJEKT_DEFS = [
  free({
    name: 'editor_project_create',
    label: N_('Legt ein neues, leeres Projekt an.'),
    title: 'Create a project',
    description: 'Creates a new, empty project with the default topology.',
    properties: { name: text('Project name.', 200, 1), description: text('Description.', 5000) },
    required: ['name'],
  }),
  writeTool({
    name: 'editor_project_update',
    label: N_('Ändert die Angaben eines Projekts oder archiviert es.'),
    title: 'Change project details',
    description: `Changes name, description, numbers, type, status, dates or tags of the project of the lease, or archives it (archived true; an archived project is read-only, its undo history and remembered bus values are dropped). An archived project only accepts archived false alone (editor_edit_begin with unarchive true).`,
    properties: {
      name: text('Project name.', 200, 1), description: text('Description.', 5000), project_number: text('Project number.'), contract_number: text('Contract number.'), project_type: text('Project type as in the ETS.', 60),
      status: text('Project status.', 60), project_start: DATE, project_end: DATE, tags: { type: 'array', maxItems: 50, items: { type: 'string' }, description: 'All tags of the project as texts (1 to 20 characters); a tag that exists with the same text keeps its color.' }, archived: { type: 'boolean', description: 'Archive or bring back.' },
    },
  }),
  {
    name: 'editor_project_open',
    label: N_('Öffnet ein Projekt für den Assistenten.'),
    title: 'Open a project',
    description: 'Opens a project for this assistant so that the other editor_* tools can use it, until it is closed or locked or the server restarts; no window of the user opens. An encrypted project needs password (only from the user, never guessed or stored); it stays encrypted. Already open: nothing happens. Archived projects cannot be opened.',
    inputSchema: schema({ project: PROJECT_PROP, password: { type: 'string', maxLength: 1000, description: 'Project password of an encrypted project.' } }, ['project']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  free({
    name: 'editor_project_copy',
    label: N_('Erstellt eine Kopie eines Projekts.'),
    title: 'Duplicate a project',
    description: 'Creates a copy of a project; the original stays unchanged.',
    properties: { project: PROJECT_PROP, name: text('Name of the copy.', 200, 1) },
    required: ['project'],
  }),
  free({
    name: 'editor_backup_create',
    label: N_('Erstellt eine Sicherung eines Projekts.'),
    title: 'Create a backup',
    description: 'Creates a backup of a project (kept until the user deletes it).',
    properties: { project: PROJECT_PROP, text: text('Note shown with the backup.', 500) },
    required: ['project'],
  }),
  writeTool({
    name: 'editor_test_create',
    label: N_('Legt Tests und Testordner an.'),
    title: 'Create tests',
    description: 'Creates a test folder (kind "folder") or a test in a folder (kind "test", optionally with its elements). Tests are never started. Deleting is not possible over MCP.',
    properties: {
      kind: { type: 'string', pattern: '^(folder|test)$', description: 'folder or test.' },
      name: text('Name.', 200, 1), folder: text('Folder name or id (kind "test").'),
      elements: listProp(ELEMENT_PROPS, ['kind'], 'Elements in order (kind "test").', ELEMENTS_MAX),
    },
    required: ['kind', 'name'],
  }),
  writeTool({
    name: 'editor_test_update',
    label: N_('Ändert Tests und Testordner.'),
    title: 'Edit tests',
    description: 'Changes the test tool of the project: rename_folder, rename_test, set_elements (replaces all elements of a test) or add_elements (appends). Tests are never started. Deleting is not possible over MCP.',
    properties: {
      action: { type: 'string', pattern: '^(rename_folder|rename_test|set_elements|add_elements)$', description: 'What to do.' },
      folder: text('Folder name or id (rename_folder).'), test: text('Test name or id (rename_test, set_elements, add_elements).'), name: text('New name.', 200, 1),
      elements: listProp(ELEMENT_PROPS, ['kind'], 'Elements in order.', ELEMENTS_MAX),
    },
    required: ['action'],
  }),
];

const OPEN_ERRORS = Object.freeze({
  projectEncrypted: 'The project is encrypted. Ask the user for the password, or ask them to open it in the editor.',
  wrongPassword: 'Wrong password. Ask the user; do not guess.',
  projectArchived: 'The project is archived and cannot be opened.',
});

export function projektTools(ctx, { openProject = null, lease, lastValues = null } = {}) {
  const { projects, projectOf, projectRef } = ctx;
  const { change } = mutationKit(ctx, { lease });
  const label = (key) => ({ key, params: {} });
  const unavailable = (what) => new ToolError(`${what} is not available here.`);
  const opened = (id) => {
    projects.markOpen(id);
    return projects.isOpen(id) ? {} : { note: 'The project is encrypted and locked; it has to be opened first (editor_project_open with the password, or the user in the editor).' };
  };

  const entryBytes = (prj, name) => projects.getAddinData(prj, TESTSUITE_ADDIN_ID, name);
  function suiteOf(prj) {
    const own = entryBytes(prj, TESTS_ENTRY);
    const legacy = own === null ? entryBytes(prj, LEGACY_SUITE_ENTRY) : null;
    const bytes = own ?? legacy;
    const suite = bytes === null ? emptySuite() : parseSuite(bytes);
    if (!suite) throw new ToolError('The tests of this project cannot be read; nothing was changed.', { failed: true });
    return { suite, legacy: legacy !== null };
  }
  function pick(list, wanted, what) {
    const s = String(wanted ?? '').trim();
    let hits = list.filter((x) => x.id === s);
    if (!hits.length) hits = list.filter((x) => String(x.name ?? '').toLowerCase() === s.toLowerCase());
    if (hits.length > 1) throw new ToolError(`${what} ${q(s)} is ambiguous; use the id: ${hits.slice(0, 20).map((x) => x.id).join(', ')}.`, { untrusted: true });
    if (!hits.length) throw new ToolError(`${what} ${q(s)} not found. Use editor_test_list.`);
    return hits[0];
  }
  const testsOf = (suite) => suite.folders.flatMap((f) => f.tests);

  function elementOf(e, gas, refs, fit, i) {
    const bad = (why) => new ToolError(`elements[${i}]: ${why}`);
    const step = newStep(e.kind);
    if (e.name !== undefined) step.name = e.name;
    if (e.suspended === true) step.suspended = true;
    if (e.kind === 'pause') {
      const ms = e.pause_ms ?? 1000;
      step.sec = Math.floor(ms / 1000); step.ms = ms % 1000;
    } else {
      if (e.group_address === undefined) throw bad('group_address is required.');
      const ga = resolveGa(gas, e.group_address);
      step.ga = ga.number;
      step.gaRef = refs.get(ga.number) ?? null;
      if (e.dpt !== undefined) { try { fit(ga, dptId(e.dpt)); } catch (x) { throw bad(x.message); } }
      if (e.kind !== 'read') step.dpt = e.dpt ?? String(ga.dpt ?? '').split(/\s+/)[0] ?? '';
      const number = (v) => { const n = Number(String(v).replace(',', '.')); if (v === undefined || !Number.isFinite(n)) throw bad('from and to must be numbers.'); return n; };
      const input = () => {
        if (dptCodable(step.dpt)) {
          let value;
          try { value = parseValue(step.dpt, e.value); } catch (x) { throw bad(x.message); }
          if (typeof value === 'bigint') value = Number(value);
          if (typeof value === 'number' && Number.isInteger(value) && !Number.isSafeInteger(value) && dptInfo(step.dpt)?.format === 'V64') throw bad('the value is too large for a test element.');
          return { value };
        }
        const n = Number(e.value);
        return { value: e.value.trim() !== '' && Number.isFinite(n) ? n : e.value };
      };
      if (e.value !== undefined) step.input = input();
      if (e.kind === 'check') {
        step.cond = e.condition ?? 'eq';
        if (step.cond === 'range') { step.from = number(e.from); step.to = number(e.to); }
      }
      if (e.kind !== 'send') {
        if (e.wait !== undefined) step.wait = e.wait;
        if (e.timeout_ms !== undefined) step.timeoutMs = e.timeout_ms;
        if (e.may_fail !== undefined) step.mayFail = e.may_fail;
      }
    }
    const errors = validateStep(step);
    if (errors.length) throw bad(`not valid (${errors.join(', ')}).`);
    return step;
  }

  const handlers = {
    async editor_project_create(args) {
      const charset = ctx.settingCharset?.();
      const created = ctx.guarded(() => projects.createProject({ name: args.name, ...(args.description !== undefined && { description: args.description }), ...(charset && { charset }) }));
      await projects.ensureMaster(created.id);
      return { project: projectRef(created), ...opened(created.id) };
    },

    async editor_project_open(args) {
      if (!openProject) throw unavailable('Opening projects');
      const row = ctx.findProject(args.project);
      if (row.damaged) throw new ToolError(`Project ${JSON.stringify(row.name)} is damaged and cannot be read.`, { untrusted: true, failed: true });
      if (row.upgrading) throw new ToolError(`Project ${JSON.stringify(row.name)} is being upgraded; try again later.`, { untrusted: true });
      let result;
      try { result = await openProject(row.id, args.password); } catch (e) {
        const code = e?.extra?.code;
        if (code === 'throttle') throw new ToolError(`Too many failed password attempts for this project; try again in ${Number(e.extra.retryAfter) || 1} seconds.`);
        if (Object.hasOwn(OPEN_ERRORS, code ?? '')) throw new ToolError(OPEN_ERRORS[code]);
        return ctx.guarded(() => { throw e; });
      }
      return { project: projectRef(row), open: true, ...(result.already && { already_open: true }) };
    },

    editor_project_update(args) {
      return change(args, label(N_('Projekteigenschaften geändert')), ({ prj }) => {
        const map = { name: 'name', description: 'description', project_number: 'projectNumber', contract_number: 'contractNumber', project_type: 'projectType', status: 'status', project_start: 'projectStart', project_end: 'projectEnd', tags: 'tags', archived: 'archived' };
        const body = {};
        for (const [from, to] of Object.entries(map)) if (args[from] !== undefined) body[to] = args[from];
        if (!Object.keys(body).length) throw new ToolError('Nothing to change.');
        if (body.tags !== undefined && (!Array.isArray(body.tags) || body.tags.some((x) => typeof x !== 'string'))) throw new ToolError('Invalid arguments: tags must be a list of texts.');
        if (body.tags !== undefined) {
          const have = projects.readProjectShared(prj).tags ?? [];
          body.tags = body.tags.flatMap((t) => {
            const same = have.filter((h) => h.text === t.trim());
            return same.length ? same : [{ text: t, color: TAG_DEFAULT_COLOR }];
          });
        }
        ctx.guarded(() => projects.updateProject(prj, body));
        if (body.archived === true) lastValues?.drop(prj);
        return { project: { id: prj, name: projects.readProjectShared(prj).name }, changed: Object.keys(args).filter((k) => map[k]), ...(body.archived === true && { consequences: ['The project is read-only now.', 'Its undo history and remembered bus values were dropped.'] }) };
      }, { unarchive: args.archived === false && Object.keys(args).every((k) => ['lease_id', 'archived'].includes(k)) });
    },

    async editor_project_copy(args) {
      const row = projectOf(args.project);
      const copy = await ctx.guarded(() => projects.duplicateProject(row.id, { ...(args.name !== undefined && { name: args.name }) }));
      return { project: projectRef(copy), copy_of: projectRef(row), ...opened(copy.id) };
    },

    async editor_backup_create(args) {
      const row = projectOf(args.project);
      const b = await ctx.guarded(() => projects.createBackup(row.id, { ...(args.text !== undefined && { text: args.text }) }));
      return { project: projectRef(row), backup: { time: b.created, size: b.size } };
    },

    editor_test_create(args) {
      return editTests(args, args.kind === 'folder' ? 'add_folder' : 'add_test');
    },

    editor_test_update(args) {
      return editTests(args, args.action);
    },
  };

  function editTests(args, action) {
    return change(args, label(N_('Testtool geändert')), ({ prj, read }) => {
      const need = (key) => { if (args[key] === undefined) throw new ToolError(`Invalid arguments: "${key}" is required for ${action}.`); return args[key]; };
      const current = suiteOf(prj);
      const { legacy } = current;
      let { suite } = current;
      const ops = [];
      const put = (name, obj) => {
        const data = serializeEntry(obj);
        if (!entryFits(data)) throw new ToolError('Too much data for one entry.');
        ops.push({ name, data });
      };
      let result;
      if (action === 'add_folder') {
        if (args.elements) throw new ToolError('Invalid arguments: "elements" belong to a test, not to a folder.');
        const id = newId();
        suite = addFolder(suite, need('name'), id);
        put(TESTS_ENTRY, suite);
        result = { folder: { name: args.name, id } };
      } else if (action === 'rename_folder') {
        const folder = pick(suite.folders, need('folder'), 'Folder');
        suite = renameFolder(suite, folder.id, need('name'));
        put(TESTS_ENTRY, suite);
        result = { folder: { name: args.name, id: folder.id } };
      } else if (action === 'add_test') {
        const folder = pick(suite.folders, need('folder'), 'Folder');
        const id = newId();
        suite = addTest(suite, folder.id, need('name'), id);
        put(TESTS_ENTRY, suite);
        const test = build(emptyTest(id), args, read, prj);
        put(testEntryName(id), test);
        result = { test: { name: args.name, id, elements: test.steps.length } };
      } else {
        const entry = pick(testsOf(suite), need('test'), 'Test');
        if (action === 'rename_test') {
          suite = renameTest(suite, entry.id, need('name'));
          put(TESTS_ENTRY, suite);
          result = { test: { name: args.name, id: entry.id } };
        } else {
          need('elements');
          const bytes = entryBytes(prj, testEntryName(entry.id));
          const old = bytes === null ? emptyTest(entry.id) : parseTest(bytes, entry.id);
          if (!old) throw new ToolError('This test cannot be read; nothing was changed.', { failed: true });
          const test = build(action === 'set_elements' ? { ...old, steps: [] } : old, args, read, prj);
          put(testEntryName(entry.id), test);
          result = { test: { name: entry.name, id: entry.id, elements: test.steps.length } };
        }
      }
      if (legacy && ops.some((o) => o.name === TESTS_ENTRY)) ops.push({ name: LEGACY_SUITE_ENTRY, delete: true });
      ctx.guarded(() => projects.batchAddinData(prj, TESTSUITE_ADDIN_ID, ops));
      return result;
    });
  }

  function build(test, args, read, prj) {
    const list = items(args, 'elements', { maxItems: ELEMENTS_MAX, items: schema(ELEMENT_PROPS, ['kind']) });
    if (!list.length) return test;
    if (test.steps.length + list.length > STEPS_MAX) throw new ToolError(`A test has at most ${STEPS_MAX} elements.`);
    const project = read();
    const gas = gaEntries(project.groupAddresses);
    const refs = gaIndex(project.groupAddresses).byNumber;
    let dpts = null;
    const fit = (entry, given) => dptFit({ projects, prj, project, entry, given, dpts: dpts ??= projects.listDpts(prj, { lang: 'en' }) ?? [] });
    return insertSteps(test, list.map((e, i) => elementOf(e, gas, refs, fit, i)));
  }

  return { handlers, sources: {} };
}
