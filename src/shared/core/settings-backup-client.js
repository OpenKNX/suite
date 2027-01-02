export const createSettingsBackupClient = (call) => ({
  get: (opts) => call('GET', '', undefined, opts),
  update: (patch) => call('PUT', '', patch),
  run: () => call('POST', '/run', {}),
  folders: (path) => call('POST', '/folders', path === undefined ? {} : { path }),
});
