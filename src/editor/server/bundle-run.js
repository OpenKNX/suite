
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './start.js';
import { builtDataDir, withoutDataArg } from './data-dir.js';
import { repoRoot } from '../../shared/repo/root.mjs';
import { passwordFromEnv } from './auth-guard.js';
import { PORTS } from '../../shared/core/ports.js';
import { resolveBrowserToken } from '../../shared/server/access/token-source.js';
import { gatewayOptionsFromEnv } from './gateway-env.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, 'public');
const version = typeof OPENKNX_VERSION === 'string' && OPENKNX_VERSION ? OPENKNX_VERSION : undefined;

export async function runBundle({ gateway = false } = {}) {
  const port = process.env.PORT || withoutDataArg(process.argv.slice(2))[0] || PORTS.editor;
  let wurzel = null;
  try { wurzel = repoRoot(import.meta.url); } catch { }
  const host = process.env.OPENKNX_HOST?.trim() || '127.0.0.1';
  const gatewayOptions = gateway ? gatewayOptionsFromEnv(process.env) : {};

  try {
    const started = startServer({
      dataDir: builtDataDir(process.argv.slice(2), wurzel),
      port,
      host,
      browserToken: resolveBrowserToken({ app: 'editor', port, host, password: passwordFromEnv() }),
      ui: { kind: 'build', dir: publicDir },
      version,
      shutdown: true,
      ...gatewayOptions,
    });
    if (gateway) delete process.env.OPENKNX_PASSWORD;
    await started;
  } catch (e) {
    if (e?.code === 'GATEWAY_CONFIG') { console.error(`Error: ${e.message}`); process.exit(2); }
    if (e?.code !== 'EADDRINUSE') throw e;
    console.error(e.message);
    process.exit(1);
  }
}
