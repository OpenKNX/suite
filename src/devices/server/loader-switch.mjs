import { openNetLink, isDeviceAddress, NET_PORT } from '../serial/console-net-link.mjs';
import { normalizeKnxSerial } from '../core/identity.mjs';

export const LOADER_TIMEOUT_MS = 60000;

const fail = (code, detail, sent = false) => Object.assign(new Error(detail), { code, detail, sent });

export async function switchToLoader({
  discovery, device, host, openLink = null, netOptions = {}, signal = null,
  timeoutMs = LOADER_TIMEOUT_MS, pollMs = 500, queryMs = 2000, now = () => Date.now(), timers = { setTimeout, clearTimeout },
}) {
  const { openLink: netOpen, port = NET_PORT, addressOk = isDeviceAddress, ...linkOptions } = netOptions;
  const aborted = (sent) => fail('aborted', 'Aborted.', sent);
  if (signal?.aborted) throw aborted(false);
  if (!addressOk(host)) throw fail('loaderConsole', 'address');
  let link = null;
  let since = 0;
  try {
    link = await (openLink ?? netOpen ?? openNetLink)({ ...linkOptions, address: host, port, signal });
    if (signal?.aborted) throw aborted(false);
    since = now();
    await link.write('loader');
  } catch (e) {
    Promise.resolve(link?.close()).catch(() => {});
    throw signal?.aborted ? aborted(false) : fail('loaderConsole', e?.code ?? e?.message ?? String(e));
  }

  const serial = normalizeKnxSerial(device.serial);
  const find = () => {
    const seen = discovery.list().filter((d) => d.loader && d.lastSeen > since && d.otaPort && d.addresses?.length);
    return seen.find((d) => serial && normalizeKnxSerial(d.serial) === serial) ?? seen.find((d) => d.addresses.includes(host)) ?? null;
  };
  const sleep = () => new Promise((resolve) => {
    const done = () => { timers.clearTimeout(id); signal?.removeEventListener('abort', done); resolve(); };
    const id = timers.setTimeout(done, pollMs);
    signal?.addEventListener('abort', done, { once: true });
  });
  try {
    let asked = null;
    for (;;) {
      if (signal?.aborted) throw aborted(true);
      if (asked === null || now() - asked >= queryMs) {
        asked = now();
        try { discovery.query?.(); } catch { }
      }
      const found = find();
      if (found) return { device: found, host: found.addresses.includes(host) ? host : found.addresses[0] };
      if (now() - since >= timeoutMs) throw fail('loaderTimeout', 'No announcement from the loader.', true);
      await sleep();
    }
  } finally { Promise.resolve(link.close()).catch(() => {}); }
}
