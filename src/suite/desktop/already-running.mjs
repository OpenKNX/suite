import { launchArgs, isQuitRequest } from './launch.mjs';

export function mayHint({ distribution, args, held }) {
  if (distribution !== 'portable' || isQuitRequest(args)) return false;
  const { windows, newEditor } = launchArgs(args);
  return !newEditor && windows.includes('start') && held();
}

export async function startBesideRunning({ hint, begin }) {
  try { await hint(); } catch { }
  begin();
}
