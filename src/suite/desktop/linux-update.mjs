import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile, spawn as nodeSpawn } from 'node:child_process';
import { UpdateFailure, classifyError } from '../../shared/core/update-errors.js';

export const PKEXEC = '/usr/bin/pkexec';
export const PAKETVERWALTER = Object.freeze({
  deb: [['/usr/bin/apt-get', 'install', '-y', '--no-remove', '-o', 'DPkg::Lock::Timeout=30']],
  rpm: [['/usr/bin/dnf', 'install', '-y', '--nogpgcheck'], ['/usr/bin/zypper', '--non-interactive', '--no-refresh', 'install', '--allow-unsigned-rpm']],
});

const AGENT = /^(gnome-shell|cinnamon|lxpolkit|budgie-wm)$|(polkit|policykit).*agent|agent.*(polkit|policykit)|^(polkit-(gnome|kde|mate|dde)|xfce-polkit|ukui-polkit)/i;

export function eigeneProzesse(uid, proc = '/proc') {
  const namen = [];
  for (const pid of fs.readdirSync(proc)) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      if (fs.statSync(path.join(proc, pid)).uid !== uid) continue;
      const argv0 = fs.readFileSync(path.join(proc, pid, 'cmdline'), 'utf8').split('\0')[0];
      if (argv0) namen.push(path.basename(argv0.split(' ')[0]));
    } catch { }
  }
  return namen;
}

export function ohneNeueRechte(status = '/proc/self/status') {
  try { return /^NoNewPrivs:\s*1$/m.test(fs.readFileSync(status, 'utf8')); } catch { return false; }
}

export function starteNeu({ app, spawn = nodeSpawn, execPath = process.execPath, args = process.argv.slice(1) }) {
  app.releaseSingleInstanceLock();
  spawn(execPath, args, { detached: true, stdio: 'ignore' }).unref();
  app.exit(0);
}

export function installerFuer(distribution, { exists = fs.existsSync, uid = process.getuid?.(), prozesse = eigeneProzesse, gesperrt = ohneNeueRechte } = {}) {
  if (!Object.hasOwn(PAKETVERWALTER, distribution) || uid === undefined || uid === 0) return null;
  if (!exists(PKEXEC) || exists('/run/ostree-booted') || gesperrt()) return null;
  const verwalter = PAKETVERWALTER[distribution].find(([cmd]) => exists(cmd));
  if (!verwalter) return null;
  let agent = false;
  try { agent = prozesse(uid).some((n) => AGENT.test(n)); } catch { }
  return agent ? verwalter : null;
}

export function installCode(err, stderr = '') {
  if (err?.code === 126) return 'auth-cancelled';
  if (err?.code === 127) return 'auth-failed';
  if (/Could not get lock|Unable to (acquire|lock)|dpkg frontend lock|System management is locked/i.test(String(stderr)) || (err?.code === 7 && /zypper/.test(String(err?.cmd)))) return 'package-locked';
  return 'install-failed';
}

export class InstallFailure extends Error {
  constructor(installCode_, detail) { super(detail); this.name = 'InstallFailure'; this.installCode = installCode_; }
}

export async function pruefeDatei(file, { size, sha512 }) {
  const hash = createHash('sha512');
  let n = 0;
  for await (const teil of fs.createReadStream(file)) { hash.update(teil); n += teil.length; }
  if (n !== size || hash.digest('base64') !== sha512) throw new UpdateFailure('checksum', `${path.basename(file)}: size or sha512 differ`);
}

export async function ladeDatei({ url, dir, entry, fetchImpl, onProgress = () => {}, signal }) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, path.basename(entry.name));
  const teilDatei = `${file}.part`;
  let fd = null;
  try {
    const res = await fetchImpl(url, { signal });
    if (res.status === 404) throw new UpdateFailure('file-missing', 'HTTP 404');
    if (res.status !== 200) throw new UpdateFailure('bad-response', `HTTP ${res.status}`);
    const hash = createHash('sha512');
    let n = 0;
    fd = fs.openSync(teilDatei, 'w', 0o600);
    for await (const teil of res.body) {
      signal?.throwIfAborted();
      n += teil.length;
      if (n > entry.size) throw new UpdateFailure('checksum', 'larger than in assets.json');
      hash.update(teil);
      fs.writeSync(fd, teil);
      onProgress((n / entry.size) * 100);
    }
    fs.closeSync(fd);
    fd = null;
    if (n !== entry.size || hash.digest('base64') !== entry.sha512) throw new UpdateFailure('checksum', 'size or sha512 differ');
    fs.renameSync(teilDatei, file);
    return file;
  } catch (e) {
    if (fd !== null) fs.closeSync(fd);
    fs.rmSync(teilDatei, { force: true });
    throw e instanceof UpdateFailure ? e : new UpdateFailure(classifyError(e), e?.message ?? String(e));
  }
}

export function linuxUpdateSupport({ distribution, dir, fetchImpl = (...a) => globalThis.fetch(...a), run = execFile, ...probe } = {}) {
  const verwalter = installerFuer(distribution, probe);
  if (!verwalter) return null;
  return {
    download: (entry, url, opts) => ladeDatei({ url, dir, entry, fetchImpl, ...opts }),
    async install(file, entry) {
      await pruefeDatei(file, entry);
      await new Promise((resolve, reject) => {
        run(PKEXEC, ['--disable-internal-agent', ...verwalter, file], { shell: false, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
          if (!err) return resolve();
          reject(new InstallFailure(installCode(err, stderr), `${verwalter[0]}: exit ${err.code}: ${String(stderr).trim().slice(-600)}`));
        });
      });
    },
  };
}
