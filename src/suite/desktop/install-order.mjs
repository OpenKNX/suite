export function createInstallOrigin() {
  let fromNetwork = false;
  const unanswered = new Set();
  return {
    async run(remote, prepare) {
      fromNetwork = !!remote;
      try { return await prepare(); } finally { fromNetwork = false; }
    },
    closing(ids) {
      unanswered.clear();
      if (fromNetwork) for (const id of ids) unanswered.add(id);
    },
    remote: () => fromNetwork,
    unload(id) { return unanswered.delete(id) || fromNetwork; },
    closed(id) { unanswered.delete(id); },
  };
}

export async function prepareInstall({ confirmQuit, closeWindows, shutdown, setPhase, log = () => {} }) {
  if (!confirmQuit()) { log('Update: Neustart abgelehnt (Rückfrage)'); return false; }
  setPhase('prepare');
  let closed = false;
  try { closed = await closeWindows(); } catch (e) { log(`Update: Fenster schließen: ${e?.message ?? e}`); }
  if (!closed) { setPhase(null); log('Update: Neustart abgebrochen (ein Fenster blieb offen)'); return false; }
  try { await shutdown(); } catch (e) { setPhase(null); throw e; }
  setPhase('launch');
  return true;
}
