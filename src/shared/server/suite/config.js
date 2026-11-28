
import { PORTS } from '../../core/ports.js';
import { parseProxies } from './trusted-proxy.js';
import { parsePeers, isDefaultPeers } from './peer-filter.js';

export const ALL_APPS = ['editor', 'devices', 'virtual'];
export const DEFAULT_HOST = '0.0.0.0';
export const DEFAULT_DATA = '/data';
export const INTERNAL_HOST = '127.0.0.1';
const LABELS = { editor: 'OpenKNX Editor', devices: 'OpenKNX Devices', virtual: 'OpenKNX Virtual' };
const FILES = { editor: 'editor/server.mjs', devices: 'devices/devices.mjs', virtual: 'virtual/bin/virtual.mjs' };
export const PROBE = '/api/auth';

export const isLoopbackHost = (h) => { const v = String(h ?? '').trim().toLowerCase(); return v === 'localhost' || v === '::1' || v === '[::1]' || /^127(\.\d{1,3}){3}$/.test(v); };
export const truthy = (v) => typeof v === 'string' && /^(1|true|yes)$/i.test(v.trim());
export function probeHost(host) {
  const h = String(host ?? '').trim();
  if (h === '' || h === '0.0.0.0' || h === '::' || h === '[::]') return '127.0.0.1';
  return h.includes(':') && !h.startsWith('[') ? `[${h}]` : h;
}

const text = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

export function publicPortOf(env, errors = []) {
  const v = text(env.OPENKNX_PORT);
  if (v === null) return PORTS.suite;
  const n = Number(v);
  if (!/^[0-9]+$/.test(v) || n < 1 || n > 65535) { errors.push(`Invalid OPENKNX_PORT ${env.OPENKNX_PORT} (a port from 1 to 65535 expected)`); return null; }
  return n;
}

function ignoredNotes(env) {
  const notes = [];
  if (truthy(env.OPENKNX_INSECURE) && typeof env.OPENKNX_PASSWORD === 'string' && env.OPENKNX_PASSWORD !== '') notes.push('OPENKNX_INSECURE is ignored: OPENKNX_PASSWORD is set');
  return notes;
}

export function localModeOf(env, local) {
  if (local !== 'token' && local !== 'dev') return null;
  if (['OPENKNX_PASSWORD', 'OPENKNX_INSECURE', 'OPENKNX_HOST'].some((k) => text(env[k]) !== null)) return null;
  return local;
}

export function suiteConfig(env = {}, { data = DEFAULT_DATA, local = null } = {}) {
  const errors = [];
  const warnings = [];
  const port = publicPortOf(env, errors);
  const localMode = localModeOf(env, local);
  const host = localMode ? INTERNAL_HOST : (text(env.OPENKNX_HOST) ?? DEFAULT_HOST);
  const password = typeof env.OPENKNX_PASSWORD === 'string' && env.OPENKNX_PASSWORD !== '' ? env.OPENKNX_PASSWORD : null;
  const insecure = password === null && (truthy(env.OPENKNX_INSECURE) || localMode !== null);
  if (password === null && localMode === null) {
    if (insecure) warnings.push(`The tools run WITHOUT a password (OPENKNX_INSECURE)`);
    else errors.push(`The tools would run on ${host}:${port ?? '?'} without a password – set OPENKNX_PASSWORD (or OPENKNX_INSECURE=1 to allow it knowingly)`);
  }
  const { nets: peers, errors: peerErrors } = parsePeers(env.OPENKNX_ALLOWED_PEERS);
  errors.push(...peerErrors);
  const peersCustom = !isDefaultPeers(peers);
  const { nets: allowedProxies, errors: proxyErrors } = parseProxies(env.OPENKNX_ALLOWED_PROXIES);
  errors.push(...proxyErrors);
  if (allowedProxies.some((n) => n.prefix === 0)) warnings.push('OPENKNX_ALLOWED_PROXIES trusts every address');
  const apps = [];
  for (const name of ALL_APPS) {
    if (name === 'virtual' && !truthy(env.OPENKNX_VIRTUAL)) continue;
    const app = { name, label: LABELS[name], prefix: `/${name}`, file: FILES[name], probe: PROBE, password, insecure, data, hosts: text(env.OPENKNX_ALLOWED_HOSTS) };
    if (name === 'virtual') app.isolated = truthy(env.OPENKNX_VIRTUAL_ISOLATED);
    apps.push(app);
  }
  return { port, host, localMode, probeHost: probeHost(host), password, allowedProxies, peers, peersCustom, apps, errors, warnings, notes: ignoredNotes(env) };
}

export const SOURCES = {
  editor: { file: 'src/editor/server/index.js', watch: ['src/editor/server', 'src/editor/core', 'src/shared/core', 'src/shared/server', 'src/shared/knx-convert/src', 'src/shared/repo'] },
  devices: { file: 'src/devices/bin/openknx-devices.mjs', watch: ['src/devices', 'src/shared/core', 'src/shared/server'] },
  virtual: {
    file: 'src/virtual/bin/openknx-virtual.mjs',
    watch: ['bin', 'bridge', 'bus', 'control', 'device', 'knxip', 'plant', 'products', 'i18n'].map((d) => `src/virtual/${d}`).concat(['src/shared/core', 'src/shared/server']),
  },
};
export const SUITE_LOCAL = '--suite-local';

export function launchOf(app, { port, secret, publicPort, data = app.data ?? DEFAULT_DATA, local = null, source = false }) {
  const mode = { OPENKNX_BEHIND_GATEWAY: '1', OPENKNX_PUBLIC_PORT: String(publicPort), OPENKNX_GATEWAY_SECRET: secret };
  const src = source ? { file: SOURCES[app.name].file, watch: SOURCES[app.name].watch } : {};
  const dev = source ? ['--dev', SUITE_LOCAL] : [];
  if (app.name === 'editor') {
    return {
      ...src,
      args: ['--data', data, ...dev],
      env: { ...mode, PORT: String(port), OPENKNX_HOST: INTERNAL_HOST, OPENKNX_PASSWORD: app.password, OPENKNX_INSECURE: app.insecure ? '1' : null, OPENKNX_ALLOWED_HOSTS: app.hosts },
    };
  }
  if (app.name === 'devices') {
    return {
      ...src,
      args: ['--data', data, ...(local && !source ? [SUITE_LOCAL] : []), ...dev],
      env: { ...mode, OPENKNX_DEVICES_PORT: String(port), OPENKNX_DEVICES_HOST: INTERNAL_HOST, OPENKNX_PASSWORD: app.password, OPENKNX_DEVICES_REMOTE: local ? null : '1', OPENKNX_INSECURE: app.insecure ? '1' : null, OPENKNX_ALLOWED_HOSTS: app.hosts },
    };
  }
  return {
    ...src,
    args: ['--data', data, ...dev, '--ui-host', INTERNAL_HOST, '--ui-port', String(port), '--behind-gateway', '--public-port', String(publicPort), ...(app.insecure ? ['--insecure'] : []), ...(app.isolated ? ['--isolated'] : [])],
    env: { OPENKNX_GATEWAY_SECRET: secret, OPENKNX_VIRTUAL_PASSWORD: app.password, OPENKNX_VIRTUAL_ALLOWED_HOSTS: app.hosts },
  };
}

const NOT_INHERITED = /^(?:PORT|OPENKNX_(?:PASSWORD|PORT|HOST|TOKEN|TRUST_PROXY|ALLOWED_PROXIES|ALLOWED_PEERS|ALLOWED_HOSTS|BEHIND_GATEWAY|PUBLIC_PORT|GATEWAY_SECRET|INSECURE|VIRTUAL|(?:EDITOR|DEVICES|VIEWER|VIRTUAL)_(?:PASSWORD|PORT|HOST|ALLOWED_HOSTS|INSECURE)))$/;

export function childEnv(base, app) {
  const out = {};
  for (const [k, v] of Object.entries(base)) if (!NOT_INHERITED.test(k)) out[k] = v;
  for (const [k, v] of Object.entries(app.env ?? {})) { if (v === null || v === undefined) delete out[k]; else out[k] = v; }
  return out;
}
