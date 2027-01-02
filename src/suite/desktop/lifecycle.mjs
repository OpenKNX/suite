
export const QUIT_ANALYZER_MS = 20_000;
export const SESSION_ANALYZER_MS = 4_000;
export const SESSION_IDLE_MS = 2_000;
export const WINDOWS_CLOSE_MS = 2_000;
export const CRASH_WAIT_MS = 30_000;

export function createLifecycle({
  app, manager, background, getSuite, clearSuite, getRequests, installPhase = () => null, flashing = () => 0, askFlash = () => true, askClose = () => true, closeNotice = () => {}, hideWindows = () => {}, restart = () => {},
  timers = globalThis, log = () => {},
}) {
  let quitting = false;
  let quitRequested = false;
  let consent = false;
  let asking = false;
  let stopped = null;
  let restartWindows = null;
  let hurry = () => {};
  const hurried = new Promise((resolve) => { hurry = resolve; });
  let ending = null;
  let windowsClosed = null;
  let noRestart = false;

  const tool = (name) => getSuite()?.tools?.[name];
  const attempt = (what, fn) => {
    try { Promise.resolve(fn()).catch((e) => log(`${what}:`, e)); } catch (e) { log(`${what}:`, e); }
  };
  let analyzerClosing = false;
  function closeAnalyzer(timeoutMs) {
    const analyzer = tool('analyzer');
    if (!analyzer || analyzerClosing) return;
    analyzerClosing = true;
    attempt('Analyzer beenden', () => analyzer.close(timeoutMs === null ? undefined : { timeoutMs }));
  }
  const toBackground = () => {
    consent = false;
    background.enter();
  };

  function askOnce(show) {
    if (asking) return false;
    asking = true;
    try { return show() === true; } finally { asking = false; }
  }
  function askQuit(parent) {
    if (asking) return false;
    consent = askOnce(() => askFlash(parent));
    log(consent ? 'Beenden trotz laufendem Aufspielen bestätigt' : 'Beenden abgelehnt: Firmware wird noch aufgespielt');
    return consent;
  }
  const keepsRunning = () => !quitting && !quitRequested && !installPhase();
  const askUnload = (parent) => (keepsRunning() ? askOnce(() => askClose(parent)) : askQuit(parent)) || quitting;
  const confirmQuit = (parent, { ask = true } = {}) => consent || quitting || flashing() === 0 || (ask && askQuit(parent));
  function abortQuit() {
    quitRequested = false;
    consent = false;
  }

  const stopBackup = () => attempt('Sicherung beenden', () => getSuite()?.settingsBackup?.stop());

  function shutdown({ fromCall = true } = {}) {
    const suite = getSuite();
    if (!suite) return stopped ?? Promise.resolve();
    stopBackup();
    stopped ??= (async () => {
      quitting = true;
      background.dispose();
      closeNotice();
      hideWindows();
      log('Suite wird beendet');
      const requests = getRequests();
      if (requests && !(await Promise.race([requests.idle({ fromCall }), hurried]))) log(`Beenden: ${requests.active} Anfrage(n) liefen noch`);
      closeAnalyzer(QUIT_ANALYZER_MS);
      const code = await suite.close().catch((err) => { log('Beenden der Suite:', err); return 1; });
      if (code) log('Beenden: nicht jedes Werkzeug war rechtzeitig fertig');
      clearSuite();
      log('beendet');
      if (restartWindows && !noRestart && !installPhase()) restart(restartWindows);
    })();
    return stopped;
  }

  function endSession(analyzerMs = SESSION_ANALYZER_MS, { pages = false } = {}) {
    noRestart = true;
    stopBackup();
    if (getSuite()) {
      timers.setTimeout(() => hurry(false), SESSION_IDLE_MS);
      if (!pages) getRequests()?.idle({ quietMs: 0 }).then(hurry);
    }
    if (!stopped) {
      const analyzer = tool('analyzer');
      if (analyzer?.flush) attempt('Analyzer schreiben', () => analyzer.flush());
      closeAnalyzer(analyzerMs);
    }
    const editor = tool('editor');
    if (editor?.flushNow) attempt('Editor schreiben', () => editor.flushNow());
    return shutdown({ fromCall: pages }).finally(() => app.quit());
  }

  function writeNow() {
    const analyzer = tool('analyzer');
    if (analyzer?.flush) attempt('Analyzer schreiben', () => analyzer.flush());
    const editor = tool('editor');
    if (editor?.flushNow) attempt('Editor schreiben', () => editor.flushNow());
  }

  return {
    shutdown,
    endSession,
    quitting: () => quitting,
    keepsRunning,
    quit: () => app.quit(),
    quitCommand() { noRestart = true; app.quit(); },
    abortQuit,
    confirmQuit,
    askQuit,
    askUnload,
    consented: () => consent,
    flashHolds: () => flashing() > 0 && !consent,
    windowClosed() {
      if (manager.count() === 0) closeNotice();
      else if (!quitRequested && !quitting && !installPhase()) consent = false;
    },
    secondStart(windows) {
      if (!quitting) return false;
      restartWindows = windows;
      return true;
    },
    guardClose(event) {
      if (!getSuite()) return;
      event.preventDefault();
      app.quit();
    },
    windowAllClosed() {
      if (windowsClosed) { windowsClosed(); return; }
      if (installPhase()) return;
      if (quitting || quitRequested || !getSuite()) app.quit(); else toBackground();
    },
    beforeQuit(event) {
      if (!getSuite()) return;
      if (installPhase() === 'launch') return;
      event.preventDefault();
      if (windowsClosed) return;
      if (installPhase() === 'prepare') return;
      if (asking) return;
      background.dismiss();
      closeNotice();
      if (!confirmQuit()) {
        abortQuit();
        if (!quitting && manager.count() === 0) toBackground();
        return;
      }
      if (windowsClosed) return;
      quitRequested = true;
      if (!quitting && manager.count() > 0) { manager.closeAll(); return; }
      shutdown().finally(() => app.quit());
    },
    querySessionEnd: writeNow,
    systemShutdown(event) {
      if (!getSuite()) return Promise.resolve();
      event?.preventDefault?.();
      stopBackup();
      ending ??= (async () => {
        quitting = true;
        noRestart = true;
        const pages = !!stopped || manager.count() > 0;
        if (!stopped && pages) {
          writeNow();
          await new Promise((resolve) => {
            const timer = timers.setTimeout(resolve, WINDOWS_CLOSE_MS);
            windowsClosed = () => { timers.clearTimeout(timer); resolve(); };
            manager.closeAll();
          });
          windowsClosed = null;
        }
        await endSession(null, { pages });
      })();
      return ending;
    },
    async crash(showDialog) {
      noRestart = true;
      quitting = true;
      stopBackup();
      let timer = null;
      const limit = new Promise((resolve) => { timer = timers.setTimeout(resolve, CRASH_WAIT_MS); });
      await Promise.race([Promise.resolve().then(() => shutdown({ fromCall: false })).catch((e) => log('Beenden nach Fehler:', e)), limit]);
      timers.clearTimeout(timer);
      try { showDialog(); } catch { }
      app.exit(1);
    },
  };
}
