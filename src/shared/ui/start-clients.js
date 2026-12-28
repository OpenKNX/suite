import { startSuiteClient } from './suite-client.js';

export function wireStartClients(options = {}) {
  return startSuiteClient({ ...options, suite: true, app: 'start', path: '_clients' });
}
