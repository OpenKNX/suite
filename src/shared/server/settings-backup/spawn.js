import { fork } from 'node:child_process';

const env = () => (process.env.TZ ? { TZ: process.env.TZ } : {});

export function spawnNode(file) {
  if (process.versions.electron) throw new Error('settings backup: Electron needs createUtilitySpawn');
  const child = fork(file, [], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: [], env: env(), windowsHide: true });
  child.unref();
  child.channel?.unref();
  return {
    post: (message) => { child.send(message, () => {}); },
    on: (event, fn) => { child.on(event, fn); },
    kill: () => { child.kill('SIGKILL'); },
  };
}

export const createUtilitySpawn = ({ utilityProcess }) => (file) => {
  const child = utilityProcess.fork(file, [], { serviceName: 'OpenKNX Restore Point', stdio: 'ignore', env: env() });
  return {
    post: (message) => { child.postMessage(message); },
    on: (event, fn) => { child.on(event, fn); },
    kill: () => { child.kill(); },
  };
};
