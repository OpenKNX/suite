import { hiddenLinks } from '../core/upgrade.js';
import { ask, createDialog, messageBlocks, YES_NO_SAFE } from './dialog.js';
import { t, tn } from './i18n.js';
import { modelFor, syncModel } from '../device/state.js';

export function createLinkGuard(ctx, { linksOf, koText, gaText, deviceName, wrap, after }) {
  const has = (st) => {
    const l = linksOf(st);
    return !!l && Object.values(l).some((gas) => gas?.length);
  };
  const hidden = (st, after, before = st.values, { branches = true, memo } = {}) => {
    if (!st?.model) return [];
    const from = before === st.values ? st.model : modelFor(st, before);
    const to = modelFor(st, after);
    return branches || from !== to ? hiddenLinks(from, before, after, linksOf(st) ?? {}, to, memo) : [];
  };

  const count = (list) => list.reduce((n, k) => n + k.gas.length, 0);

  const lineOf = ({ ko, gas }) => `${ko}  →  ${gas.join(', ')}`;

  function confirm(entries, { lead = null, signal = null, brief = false } = {}) {
    if (brief) {
      return ask(t('Mit dieser Änderung werden Gruppenverknüpfungen gelöscht.'), {
        title: t('Verknüpfungen entfernen'), kind: 'warning', icon: 'alert-outline', buttons: YES_NO_SAFE(), signal,
        content: messageBlocks([t('Die betroffenen Kommunikationsobjekte werden am Schluss angezeigt.'), t('Fortfahren?')]),
      });
    }
    const n = entries.reduce((sum, e) => sum + count(e.hidden), 0);
    const head = tn(n, 'Mit dieser Änderung geht 1 Verknüpfung verloren.', 'Mit dieser Änderung gehen {n} Verknüpfungen verloren.');
    const several = new Set(entries.map((e) => e.st)).size > 1;
    const sections = entries.map(({ st, hidden: list }) => ({
      head: several ? deviceName(st) : undefined,
      items: describe(st, list).map(lineOf),
    }));
    return ask(lead ?? head, {
      title: lead ? t('Standardwerte laden') : t('Verknüpfungen entfernen'), kind: 'warning', icon: 'alert-outline',
      buttons: YES_NO_SAFE(), signal,
      content: messageBlocks([lead ? head : null, ...sections, t('Die Gruppenadressen bleiben im Projekt bestehen.'), lead ? null : t('Trotzdem ändern?')]),
    });
  }

  async function commit(st, hidden0, info, run, onRemoved = null) {
    const confirmed = new Set(hidden0.map((k) => k.com));
    let saved = false;
    let lost = [];
    await wrap(st, { ...info, parts: ['values', 'links'], viewer: true, appId: st.appId }, async (h) => {
      const before = { ...st.values };
      const modelBefore = st.model;
      await run();
      syncModel(st);
      lost = hiddenLinks(modelBefore, before, st.values, linksOf(st) ?? {}, st.model).filter((k) => confirmed.has(k.com));
      st.pendingUnlink = lost.map((k) => k.com);
      try { saved = (await ctx.saveState(st)) !== false; } catch { saved = false; } finally { st.pendingUnlink = null; }
      if (!saved) h?.cancel?.();
    });
    if (saved) { onRemoved?.(lost); await after(st); }
    return saved;
  }

  const describe = (st, list) => list.map((k) => ({ ko: koText(k), gas: k.gas.map((id) => gaText(st, id)) }));

  const removedReport = (st, removed) => {
    const items = describe(st, removed);
    const name = deviceName(st);
    const n = count(removed);
    return () => createDialog(document.body, {
      title: t('Entfernte Verknüpfungen'), kind: 'info', text: tn(n, '1 Verknüpfung entfernt', '{n} Verknüpfungen entfernt'),
      content: messageBlocks([{ head: st === ctx.S ? undefined : name, items: items.map(lineOf), max: items.length }]), buttons: [{ label: t('OK'), value: true, primary: true }],
    }).result;
  };

  const links = (st) => Object.entries(linksOf(st) ?? {}).map(([com, gas]) => ({ com, gas: gas ?? [] }));

  return { has, hidden, links, describe, refresh: after, confirm, commit, removedReport };
}
