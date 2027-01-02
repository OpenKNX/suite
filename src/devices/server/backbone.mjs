export function createBackbone({ projects = null, keyring = null, quietMs = 3000, now = Date.now } = {}) {
  let memo = null;
  let quiet = false;
  const fromProject = () => {
    if (quiet && memo && now() - memo.at < quietMs) return memo.value;
    let value = null;
    try { value = projects?.backbone?.() ?? null; } catch { value = null; }
    memo = { value, at: now() };
    return value;
  };
  return {
    quietly(fn) {
      const outer = quiet;
      quiet = true;
      try { return fn(); } finally { quiet = outer; }
    },
    key() {
      const p = fromProject();
      if (p?.mode === 'off') return null;
      if (p?.key) return p.key;
      try { return keyring?.backboneKey?.() ?? null; } catch { return null; }
    },
    open: () => fromProject()?.mode === 'off',
  };
}
