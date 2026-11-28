
import { startServer } from './start.js';
import { devDataDir, withoutDataArg } from './data-dir.js';
import { parseArgs } from './dev-args.js';
import { PORTS } from '../../shared/core/ports.js';
import { repoRoot } from '../../shared/repo/root.mjs';
import { passwordFromEnv } from './auth-guard.js';
import { resolveBrowserToken } from '../../shared/server/access/token-source.js';
import { gatewayOptionsFromEnv } from './gateway-env.js';

const ROOT = repoRoot(import.meta.url);

const DEV_HOST = process.env.OPENKNX_DEV_HOST || '127.0.0.1';

const { dev, port } = parseArgs(withoutDataArg(process.argv.slice(2)), process.env, PORTS.editor);

const suiteDev = dev && process.argv.slice(2).includes('--suite-local');
const gatewayOptions = suiteDev ? gatewayOptionsFromEnv(process.env) : {};

try {
  await startServer({
    dataDir: devDataDir(process.argv.slice(2), ROOT),
    port,
    dev,
    host: suiteDev ? '127.0.0.1' : DEV_HOST,
    browserToken: resolveBrowserToken({ app: 'editor', port, host: DEV_HOST, password: passwordFromEnv(), dev, persist: false }),
    ui: { kind: 'source', root: ROOT },
    shutdown: true,
    ...gatewayOptions,
  });
  if (suiteDev) delete process.env.OPENKNX_PASSWORD;
} catch (e) {
  if (e?.code === 'GATEWAY_CONFIG') { console.error(`Error: ${e.message}`); process.exit(2); }
  if (e?.code !== 'EADDRINUSE') throw e;
  console.error(e.message);
  process.exit(1);
}
