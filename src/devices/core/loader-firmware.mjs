
export function loaderLacksFirmware(device) {
  if (!device?.loader || device.version) return false;
  const m = /^(\d+)\.(\d+)/.exec(String(device.loaderVersion ?? ''));
  return Boolean(m) && (Number(m[1]) > 0 || Number(m[2]) >= 6);
}
