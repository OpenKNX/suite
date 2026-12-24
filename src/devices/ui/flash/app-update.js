const twoParts = (text) => { const m = /^\s*v?(\d+)\.(\d+)(?!\d)/i.exec(String(text ?? '')); return m ? [Number(m[1]), Number(m[2])] : null; };

export function appUpdateNeeded({ check = null, newVersion = null, sameApp = () => false, project = null, previous = null } = {}) {
  const any = check === '*';
  const want = any ? null : twoParts(check) ?? twoParts(newVersion);
  if (!any && !want) return null;
  for (const source of [project, previous]) {
    const have = twoParts(source?.version);
    if (!source?.number || !have || !sameApp(source.number)) continue;
    return any ? false : have[0] !== want[0] || have[1] !== want[1];
  }
  return null;
}
