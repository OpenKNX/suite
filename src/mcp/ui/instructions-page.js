import { el } from '../../shared/ui/dom.js';
import { t, pt, locale } from '../../shared/ui/i18n.js';
import { ask } from '../../shared/ui/dialog.js';
import { sectionHead } from '../../shared/ui/settings-card.js';

const norm = (text) => String(text ?? '').replace(/\r\n?/g, '\n');
const read = (data) => ({ ...data, text: norm(data?.text) });

function changedText({ updated_at: at, updated_by: by }) {
  const date = at ? new Date(at) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const when = date.toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });
  if (by?.kind === 'token') return t('Zuletzt geändert am {date} vom Agenten „{name}“', { date: when, name: by.name ?? '' });
  return t('Zuletzt geändert am {date} in der Oberfläche', { date: when });
}

function createPromptCard({ part, icon, title, hint, api, setStatus }) {
  let base = null;
  let running = null;
  let again = false;
  let missed = false;
  let shown = false;
  let loads = 0;
  let destroyed = false;
  const life = new AbortController();

  const hintId = `mcp-instructions-${part}-help`;
  const field = el('textarea', 'project-input is-multiline', { id: `mcp-instructions-${part}`, disabled: true, spellcheck: 'false', 'aria-label': title, 'aria-describedby': hintId });
  const meta = el('p', 'settings-hint mcp-instr-meta', {});
  const button = (id, symbol, text) => el('button', 'btn', { type: 'button', id: `mcp-instructions-${part}-${id}`, disabled: true }, el('span', `mdi mdi-${symbol}`, { 'aria-hidden': 'true' }), el('span', '', { text }));
  const reset = button('reset', 'restore', pt('Knopf', 'Zurücksetzen'));
  const save = button('save', 'content-save-outline', t('Speichern'));
  const element = el('section', 'settings-section settings-mcp-wide mcp-instr-card', { 'data-section': `mcp-prompt-${part}` },
    sectionHead(icon, title), el('p', 'settings-hint', { id: hintId, text: hint }), field, el('div', 'mcp-instr-foot', {}, meta, reset, save));

  const dirty = () => !!base && field.value !== base.text;
  const tooLong = (text) => !!base?.max_length && text.length > base.max_length;

  function paint() {
    field.disabled = !base;
    meta.textContent = base ? changedText(base) : '';
  }
  function mark() {
    save.disabled = reset.disabled = !dirty();
    const long = tooLong(field.value);
    field.classList.toggle('is-invalid', long);
    if (long) { field.setAttribute('aria-invalid', 'true'); field.title = t('Höchstens {n} Zeichen', { n: base.max_length }); }
    else { field.removeAttribute('aria-invalid'); field.removeAttribute('title'); }
  }
  function apply(data, held) {
    const follow = field.value === held;
    base = read(data);
    if (follow && field.value !== base.text) field.value = base.text;
    paint();
    mark();
  }

  async function reload() {
    if (destroyed) return;
    const no = ++loads;
    let data;
    try { data = await api.get(); }
    catch (e) { if (!destroyed && !base && no === loads && e.code !== 'network') setStatus(e.message, true); return; }
    if (destroyed || no !== loads || running || dirty()) return;
    apply(data, field.value);
  }

  async function conflict(mine) {
    const theirs = read(await api.get());
    if (theirs.text === mine) { apply(theirs, mine); return true; }
    if (destroyed) return false;
    const by = theirs.updated_by;
    const text = by?.kind === 'token'
      ? t('Der Agent „{name}“ hat den {prompt} inzwischen geändert. Welche Fassung soll gelten?', { name: by.name ?? '', prompt: title })
      : t('Der {prompt} wurde inzwischen in einem anderen Fenster geändert. Welche Fassung soll gelten?', { prompt: title });
    const choice = await ask(text, { icon: 'help-circle-outline', title, signal: life.signal,
      buttons: [{ label: t('Meine Fassung'), value: 'mine', primary: true }, { label: t('Geänderte Fassung'), value: 'theirs' }, { label: t('Abbrechen'), value: null }] });
    if (choice === 'mine') { base = theirs; paint(); return saveOnce(); }
    if (choice === 'theirs') { apply(theirs, field.value); return true; }
    return false;
  }

  async function saveOnce() {
    if (!dirty()) return true;
    const text = field.value;
    if (tooLong(text)) {
      setStatus(t('Nicht gespeichert: Der {prompt} ist länger als {n} Zeichen.', { prompt: title, n: base.max_length }), true);
      return false;
    }
    try {
      try { apply(await api.put({ text, revision: base.revision }), text); }
      catch (e) {
        if (e.code !== 'conflict') throw e;
        return await conflict(text);
      }
      return true;
    } catch (e) {
      if (!destroyed) setStatus(e.message, true);
      return false;
    }
  }

  function flush() {
    if (destroyed) return Promise.resolve(true);
    if (running) { again = true; return running; }
    if (!dirty()) return Promise.resolve(true);
    running = (async () => {
      let ok;
      do { again = false; ok = await saveOnce(); } while (again && ok && !destroyed);
      return ok;
    })().finally(() => {
      running = null;
      if (missed && !destroyed && !dirty()) reload();
      missed = false;
    });
    return running;
  }

  const refocus = (b) => { if (b.disabled && !destroyed && [b, document.body].includes(document.activeElement)) field.focus({ preventScroll: true }); };
  save.addEventListener('click', async () => { await flush(); refocus(save); });
  reset.addEventListener('click', () => {
    field.value = base.text;
    mark();
    refocus(reset);
    if (!running) reload();
  });
  field.addEventListener('input', mark);
  window.addEventListener('beforeunload', (e) => {
    if (dirty()) { e.preventDefault(); e.returnValue = ''; }
  }, { signal: life.signal });

  return {
    element,
    setVisible(on) {
      if (on === shown) return;
      shown = on;
      if (on) reload();
    },
    reload,
    receive(revision) {
      if (running) missed = true;
      else if (!base || revision !== base.revision) reload();
    },
    flush,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      life.abort();
      element.remove();
    },
  };
}

export function createInstructionsPage({ api, setStatus }) {
  const cards = {
    base: createPromptCard({ part: 'base', icon: 'account-edit-outline', title: t('Grundprompt'), api: api.base, setStatus,
      hint: t('Deine festen Vorgaben. Der Agent bekommt sie mit seiner Anleitung und kann sie nicht ändern. Keine Passwörter eintragen.') }),
    additional: createPromptCard({ part: 'additional', icon: 'robot-outline', title: t('Zusatzprompt'), api: api.additional, setStatus,
      hint: t('Hier hält der Agent selbst fest, was er lernt, z. B. Muster aus deinen Projekten. Du kannst den Text jederzeit ändern. Keine Passwörter eintragen.') }),
  };
  const all = Object.values(cards);
  const element = el('div', 'settings-page mcp-instr', {}, ...all.map((c) => c.element));
  return {
    element,
    show(part) {
      element.hidden = !part;
      for (const [id, c] of Object.entries(cards)) { c.element.hidden = id !== part; c.setVisible(id === part); }
    },
    reload() { for (const c of all) c.reload(); },
    receive(part, revision) { cards[part]?.receive(revision); },
    async flush() { let ok = true; for (const c of all) ok = (await c.flush()) !== false && ok; return ok; },
    destroy() { for (const c of all) c.destroy(); element.remove(); },
  };
}
