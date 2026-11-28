#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { runServerProcess, plainEnv, gatewayEnv } from './main.mjs';

export * from './main.mjs';

function isDirectRun() {
  try { return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; }
}
export const suiteDevMode = (argv) => argv.includes('--suite-local') && argv.includes('--dev');
if (isDirectRun()) runServerProcess(suiteDevMode(process.argv.slice(2)) ? gatewayEnv() : plainEnv());
