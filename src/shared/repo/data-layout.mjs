
export const DATA_FORMAT = 1;

function trennzeichen(pfad) {
  return /^[A-Za-z]:|\\/.test(String(pfad)) && !String(pfad).startsWith('/') ? '\\' : '/';
}

function verbinden(basis, ...teile) {
  const sep = trennzeichen(basis);
  let ergebnis = String(basis).replace(/[\\/]+$/, '') || (sep === '/' ? '' : String(basis));
  for (const teil of teile) ergebnis += sep + teil;
  return ergebnis;
}

export function suiteRoot({ platform = 'linux', env = {}, repoRoot, mode = 'dev', override = null } = {}) {
  if (override) return override;
  if (mode === 'docker') return '/data';
  if (mode === 'dev') {
    if (!repoRoot) throw new Error('suiteRoot: repoRoot fehlt (Modus dev)');
    return verbinden(repoRoot, 'data');
  }
  if (mode !== 'desktop') throw new Error(`suiteRoot: unbekannter Modus ${mode}`);
  const home = env.HOME || env.USERPROFILE || '';
  if (platform === 'win32') {
    const lokal = env.LOCALAPPDATA || (env.USERPROFILE ? verbinden(env.USERPROFILE, 'AppData', 'Local') : '');
    if (!lokal) throw new Error('suiteRoot: LOCALAPPDATA fehlt');
    return verbinden(lokal, 'OpenKNX', 'Suite');
  }
  if (platform === 'darwin') {
    if (!home) throw new Error('suiteRoot: HOME fehlt');
    return verbinden(home, 'Library', 'Application Support', 'OpenKNX', 'Suite');
  }
  const daten = env.XDG_DATA_HOME || (home ? verbinden(home, '.local', 'share') : '');
  if (!daten) throw new Error('suiteRoot: HOME fehlt');
  return verbinden(daten, 'OpenKNX', 'Suite');
}

function desktop(dir, mitView) {
  const d = verbinden(dir, 'desktop');
  const r = { dir: d, browser: verbinden(d, 'browser'), window: verbinden(d, 'window.json') };
  if (mitView) r.view = verbinden(d, 'view.json');
  return r;
}

export function dataLayout(root) {
  const j = (...t) => verbinden(root, ...t);
  const catalogDir = j('shared', 'catalog');
  const editorDir = j('editor');
  const devicesDir = j('devices');
  const virtualDir = j('virtual');
  const logsDir = j('logs');
  const desktopDir = j('shared', 'desktop');
  return {
    root,
    version: j('version.json'),
    logs: {
      dir: logsDir,
      server: verbinden(logsDir, 'server.log'),
      editor: verbinden(logsDir, 'editor.log'),
      telegram: verbinden(logsDir, 'telegram.log'),
      devices: verbinden(logsDir, 'devices.log'),
      flash: verbinden(logsDir, 'flash.log'),
      virtual: verbinden(logsDir, 'virtual.log'),
    },
    shared: {
      dir: j('shared'),
      theme: j('shared', 'theme.json'),
      sessions: j('shared', 'sessions.json'),
      updateCheck: j('shared', 'update-check.json'),
      updateInstall: j('shared', 'update-install.json'),
      desktop: { dir: desktopDir, browser: verbinden(desktopDir, 'browser'), window: verbinden(desktopDir, 'window-starter.json'), update: verbinden(desktopDir, 'update') },
      catalogDir,
      catalogIndex: verbinden(catalogDir, 'catalog.json'),
      catalogBak: verbinden(catalogDir, 'catalog.bak.json'),
      products: verbinden(catalogDir, 'products'),
      catalogState: verbinden(catalogDir, 'state'),
      catalogOnline: verbinden(catalogDir, 'online'),
      master: j('shared', 'master'),
      icons: j('shared', 'icons'),
      vendorIcons: j('shared', 'icons', 'vendor'),
      connections: j('shared', 'connections.json'),
      connectionsBak: j('shared', 'connections.bak.json'),
      language: j('shared', 'language.json'),
      languageBak: j('shared', 'language.bak.json'),
      keyring: j('shared', 'keyring.knxkeys'),
      keyringBak: j('shared', 'keyring.bak.knxkeys'),
      keyringLock: j('shared', 'keyring.lock'),
      keyringDamaged: j('shared', 'keyring.damaged-'),
      settingsBackup: j('shared', 'settings-backup.json'),
      settingsBackupBak: j('shared', 'settings-backup.bak.json'),
      settingsBackupState: j('shared', 'settings-backup-state.json'),
      settingsBackupLock: j('shared', 'settings-backup.lock'),
      settingsBackupWork: j('shared', 'settings-backup-work'),
      access: j('shared', 'access.json'),
      mcpAccess: j('shared', 'mcp-access.json'),
      mcpAccessBak: j('shared', 'mcp-access.bak.json'),
      mcpToken: j('shared', 'mcp-token.json'),
      mcpTokenBak: j('shared', 'mcp-token.bak.json'),
      mcpInstructionsBase: j('shared', 'mcp-instructions-base.json'),
      mcpInstructionsBaseBak: j('shared', 'mcp-instructions-base.bak.json'),
      mcpInstructions: j('shared', 'mcp-instructions.json'),
      mcpInstructionsBak: j('shared', 'mcp-instructions.bak.json'),
      mcpLog: j('shared', 'mcp-log.jsonl'),
      mcpLogOld: j('shared', 'mcp-log.json'),
      mcpLogSettings: j('shared', 'mcp-log-settings.json'),
      mcpLogSettingsBak: j('shared', 'mcp-log-settings.bak.json'),
    },
    editor: {
      dir: editorDir,
      projects: verbinden(editorDir, 'projects'),
      settings: verbinden(editorDir, 'settings.json'),
      settingsBak: verbinden(editorDir, 'settings.bak.json'),
      secureAccess: verbinden(editorDir, 'secure-access.json'),
      interfaceApdu: verbinden(editorDir, 'interface-apdu.json'),
      work: verbinden(editorDir, 'work'),
      uploads: verbinden(editorDir, 'work', 'uploads'),
      exports: verbinden(editorDir, 'work', 'exports'),
      sources: verbinden(editorDir, 'work', 'sources'),
      cache: verbinden(editorDir, 'cache'),
      modelCache: verbinden(editorDir, 'cache', 'models'),
      parCache: verbinden(editorDir, 'cache', 'par'),
      view: verbinden(editorDir, 'view.json'),
      desktop: desktop(editorDir, true),
    },
    devices: {
      dir: devicesDir,
      devicesJson: verbinden(devicesDir, 'devices.json'),
      catalog: verbinden(devicesDir, 'catalog'),
      catalogImports: verbinden(devicesDir, 'catalog', 'imports'),
      catalogFavorites: verbinden(devicesDir, 'catalog', 'favorites.json'),
      catalogAssets: verbinden(devicesDir, 'catalog', 'assets'),
      catalogImages: verbinden(devicesDir, 'catalog', 'images'),
      hardware: verbinden(devicesDir, 'hardware.json'),
      files: verbinden(devicesDir, 'files'),
      settings: verbinden(devicesDir, 'settings.json'),
      settingsBak: verbinden(devicesDir, 'settings.bak.json'),
      view: verbinden(devicesDir, 'view.json'),
      desktop: desktop(devicesDir, true),
    },
    virtual: {
      dir: virtualDir,
      states: verbinden(virtualDir, 'states'),
      defaultState: verbinden(virtualDir, 'states', 'default.xml'),
      settings: verbinden(virtualDir, 'settings.json'),
      desktop: desktop(virtualDir, false),
    },
  };
}

export function projectLayout(projectDir) {
  const work = verbinden(projectDir, 'work');
  return {
    dir: projectDir,
    checkpoints: verbinden(projectDir, 'checkpoints'),
    backups: verbinden(projectDir, 'backups'),
    legacyArchive: verbinden(projectDir, 'archive'),
    work: {
      dir: work,
      rekey: verbinden(work, 'rekey'),
      restore: verbinden(work, 'restore'),
      upgrade: verbinden(work, 'upgrade'),
      products: verbinden(work, 'products'),
    },
    cache: verbinden(projectDir, 'cache'),
    knxproj: verbinden(projectDir, 'knxproj'),
    view: verbinden(projectDir, 'view'),
    products: verbinden(projectDir, 'catalog'),
    catalogIndex: verbinden(projectDir, 'catalog.json'),
    attachments: verbinden(projectDir, 'attachments'),
    attachmentsIndex: verbinden(projectDir, 'attachments.json'),
    summary: verbinden(projectDir, 'summary.json'),
    manage: verbinden(projectDir, 'manage.json'),
    cover: verbinden(projectDir, 'cover'),
    coverNone: verbinden(projectDir, 'cover.none'),
    vault: verbinden(projectDir, 'vault.json'),
  };
}

export function parseDataArg(argv) {
  const a = Array.isArray(argv) ? argv : [];
  for (let i = 0; i < a.length; i++) {
    const s = String(a[i]);
    if (s === '--data') {
      const w = a[i + 1];
      return w !== undefined && !String(w).startsWith('--') && String(w) !== '' ? String(w) : null;
    }
    if (s.startsWith('--data=')) return s.slice(7) || null;
  }
  return null;
}
