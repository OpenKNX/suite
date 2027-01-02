const enc = encodeURIComponent;

export const createConnectionsClient = (call) => ({
  list: () => call('GET', 'diagnostics/connections'),
  add: (c) => call('POST', 'diagnostics/connections', c),
  update: (id, c) => call('PUT', `diagnostics/connections/${enc(id)}`, c),
  remove: (id) => call('DELETE', `diagnostics/connections/${enc(id)}`),
  test: (c) => call('POST', 'diagnostics/connections/test', c),
});

export const createApduMaxClient = (call) => ({
  get: (opts) => call('GET', 'apdu-max', undefined, opts),
  set: (apduMax) => call('PUT', 'apdu-max', { apduMax }),
});
