import { createClientLink, clientsUrl } from '../platform/client-link.js';
import { pageIdentity } from '../platform/window-identity.js';

export function startSuiteClient({ suite, app, path = '../_clients', projects, identity, doc = globalThis.document, win = globalThis.window, WebSocketImpl = globalThis.WebSocket }) {
  if (suite !== true) return null;
  try {
    const link = createClientLink({ url: clientsUrl(path, win.location.href), app, identity: identity ?? pageIdentity(), projects, doc, win, WebSocketImpl });
    link.start();
    return link;
  } catch { return null; }
}
