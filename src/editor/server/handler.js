import fs from 'node:fs';
import { createServer } from './app.js';
import { runApp, aboutOf, settleJobs } from './start.js';
import { isOnlineCapCall } from './online-cap-path.js';
import { flushDeferred } from './store/projects/deferred.js';
import { systemUsb } from './usb/system-usb.mjs';
import { createGlobalCatalogAdd } from './global-catalog-add.js';
import { gatewaySecretError } from '../../shared/server/access/gateway.js';
import { applySecurityHeaders } from '../../shared/server/security-headers.js';

export function createEditorHandler({ dataDir, ui = { kind: 'none' }, gatewaySecret, passwordByGateway = true, password = '', throttle = true, publicPort = null, allowedHosts = [], masterFetch = globalThis.fetch, calcSpawn, probeWorker, usb = null, version, buildTime, shownVersion, dev = false, name = 'OpenKNX Editor', log = console.log, extra = {} } = {}) {
  if (!dataDir) throw new Error('createEditorHandler: dataDir fehlt');
  const bad = gatewaySecretError(gatewaySecret);
  if (bad) throw Object.assign(new Error(bad), { code: 'GATEWAY_CONFIG' });
  fs.mkdirSync(dataDir, { recursive: true });
  const app = createServer({
    ...extra, dataDir, ui, dev, log, allowedHosts, masterFetch, calcSpawn, usb: usb === 'system' ? systemUsb() : usb, ...(probeWorker && { probeWorker }),
    behindGateway: true, publicPort, gatewaySecret, passwordByGateway, password: passwordByGateway ? '' : password, throttle,
    about: aboutOf({ version, buildTime, dev, shownVersion }),
  });
  let running = null;
  let closing = null;

  const handler = (req, res) => {
    applySecurityHeaders(req, res);
    if (closing) { res.statusCode = 503; res.setHeader('Connection', 'close'); res.end(); return; }
    app(req, res);
  };

  const start = () => {
    if (running || closing) return;
    app.locals.sweepStale?.();
    log(`Datenverzeichnis: ${dataDir}`);
    log(`${name}${version ? ` ${version}` : ''}${buildTime ? ` (Build ${buildTime})` : ''} läuft in der Suite (${app.locals.catalog.listProducts().length} Produkte im Katalog)`);
    running = runApp(app, { dev, ui, log });
  };

  const close = () => {
    closing ??= (running ? running.close() : closeUnstarted(app));
    return closing;
  };

  const flushNow = () => flushDeferred();

  const addToGlobalCatalog = (...args) => createGlobalCatalogAdd({ catalog: app.locals.catalog, projects: app.locals.projects, probePool: app.locals.probePool })(...args);

  return { app, handler, flushNow, ownAuth: isOnlineCapCall, start, close, ready: () => Boolean(running) && !closing, mcp: app.locals.mcp, addToGlobalCatalog, busShare: app.locals.busShare };
}

async function closeUnstarted(app) {
  app.locals.offSettingsBackup?.();
  app.locals.projectLive?.close();
  app.locals.listsLive?.close();
  app.locals.monitorsLive?.close();
  app.locals.connectionsLive?.close();
  app.locals.eventTopics?.close();
  app.locals.events?.closeAll();
  await settleJobs(app.locals.sourceJobs);
  app.locals.projects?.sources?.closeAll();
  await app.locals.projects?.closePrepare?.();
  await app.locals.probePool?.close();
  await app.locals.telegramLog?.flush?.();
}
