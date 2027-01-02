
export const POLL_MS = 2000;
export const TRAY_WAIT_MS = 30_000;

export function createBackground({ activity = () => null, busy = () => false, network = () => null, createTray, trayShown = () => true, createGuard, keepAwake = () => null, silent = () => false, ask, texts, open, quit, defer = setImmediate, timers = globalThis, pollMs = POLL_MS, log = () => {} }) {
  let on = false;
  let ended = false;
  let tray = null;
  let seen = true;
  let noted = false;
  let guard = null;
  let poll = null;
  let shown = '';
  let awake = false;
  let release = null;
  let question = null;
  let dismissed = false;
  let trayWait = null;
  let declined = false;

  const recording = () => !!activity()?.wanted;
  const online = () => !!network()?.enabled;

  const watch = () => { if (!ended) poll ??= timers.setInterval(tick, pollMs); };
  function unwatch() {
    if (poll !== null) timers.clearInterval(poll);
    poll = null;
  }

  const note = (text) => { if (!noted) log(text); noted = true; };
  const actions = { open: (name) => open(name), quit: () => quit() };
  function update(state) {
    if (!tray) return;
    const model = texts(state, { flashing: busy() });
    const key = JSON.stringify(model);
    if (key === shown) return;
    try { tray.update(model, actions); shown = key; } catch (e) { log(`Symbol aktualisieren: ${e?.message ?? e}`); }
  }
  function makeTray() {
    if (tray) return;
    try { tray = createTray(); seen = true; shown = ''; } catch (e) { note(`Kein Symbol neben der Uhr: ${e?.message ?? e}`); }
  }
  function removeTray() {
    const old = tray;
    tray = null;
    if (old) defer(() => { try { old.destroy(); } catch (e) { log(`Symbol entfernen: ${e?.message ?? e}`); } });
  }
  function dropUnseen() {
    if (on || seen || !tray) return;
    note('Kein Symbol neben der Uhr: der Desktop zeigt es nicht an');
    removeTray();
  }
  function checkShown(done = () => {}) {
    const asked = tray;
    const answer = (yes) => {
      if (asked && asked === tray) { seen = yes; if (yes) noted = false; dropUnseen(); }
      done(yes);
    };
    const now = tray ? trayShown() : false;
    if (typeof now === 'boolean') answer(now);
    else now.catch(() => false).then(answer);
  }
  function show() {
    if (ended || tray) return;
    makeTray();
    update(activity());
    if (tray) checkShown();
  }

  function followAwake() {
    const need = on && !ended && (online() || recording() || busy());
    if (need === awake) return;
    awake = need;
    try {
      if (need) release = keepAwake();
      else { release?.(); release = null; }
    } catch (e) { log(`Ruhezustand: ${e?.message ?? e}`); }
  }

  function tick() {
    if (declined && !busy()) {
      log('Ohne Symbol und ohne Zustimmung: das Programm wird beendet');
      unwatch();
      quit();
      return;
    }
    followAwake();
    update(activity());
  }

  function askUser({ onlyUnseen = false } = {}) {
    const own = new AbortController();
    const { signal } = own;
    question = own;
    dismissed = false;
    const settle = () => { if (question === own) question = null; };
    checkShown((withTray) => {
      if (signal.aborted || poll === null) return;
      if (onlyUnseen && withTray) { settle(); return; }
      Promise.resolve(ask({ tray: withTray, network: online(), flashing: busy(), signal }))
        .then((end) => { if (signal.aborted) return; settle(); if (end) { declined = !withTray; quit(); } })
        .catch((e) => {
          log(`Frage zum letzten Fenster: ${e?.message ?? e}`);
          if (signal.aborted) return;
          settle();
          if (!withTray) { declined = true; if (!busy()) quit(); }
        });
    });
  }
  function dismiss() {
    if (!question) return;
    question.abort();
    question = null;
    dismissed = true;
  }
  function awaitTray() {
    const own = { timer: null };
    trayWait = own;
    let left = Math.ceil(TRAY_WAIT_MS / pollMs);
    let missed = false;
    const attempt = () => {
      makeTray();
      update(activity());
      checkShown((yes) => {
        if (trayWait !== own) return;
        if (yes) {
          trayWait = null;
          if (missed) { removeTray(); makeTray(); update(activity()); }
          return;
        }
        missed = true;
        if (left-- > 0) { own.timer = timers.setTimeout(attempt, pollMs); return; }
        trayWait = null;
        log('Start im Hintergrund: der Desktop zeigt kein Symbol an, das Startfenster geht auf');
        open('start');
      });
    };
    attempt();
  }
  function stopTrayWait() {
    if (trayWait) timers.clearTimeout(trayWait.timer);
    trayWait = null;
  }
  function endWindowless() {
    stopTrayWait();
    dismiss();
    dismissed = false;
    followAwake();
  }

  return {
    start() { watch(); show(); },
    active: () => on,
    enter({ quiet = false } = {}) {
      if (on) {
        watch();
        if (dismissed) askUser({ onlyUnseen: true });
        return;
      }
      on = true;
      followAwake();
      try { guard ??= createGuard(); } catch (e) { log(`Verstecktes Fenster: ${e?.message ?? e}`); }
      makeTray();
      update(activity());
      watch();
      log(`${quiet ? 'Start im Hintergrund, kein Fenster' : 'Alle Fenster zu, das Programm läuft weiter'} (Netzwerkzugriff ${online() ? 'ein' : 'aus'}${recording() ? ', Aufzeichnung' : ''}${busy() ? ', Firmware wird aufgespielt' : ''})`);
      if (quiet) awaitTray(); else askUser({ onlyUnseen: silent() });
    },
    dismiss,
    leave() {
      if (on) {
        on = false;
        declined = false;
        endWindowless();
        try { guard?.destroy(); } catch (e) { log(`Verstecktes Fenster entfernen: ${e?.message ?? e}`); }
        guard = null;
        watch();
      }
      dropUnseen();
      show();
    },
    dispose() {
      ended = true;
      unwatch();
      removeTray();
      endWindowless();
    },
  };
}
