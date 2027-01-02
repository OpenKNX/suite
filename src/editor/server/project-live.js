export function createProjectLive({ send, stateOf, wanted = () => true, isOpen = () => true, waitMs = 150 }) {
  const pending = new Map();
  let closed = false;

  function flush(prj) {
    const x = pending.get(prj);
    pending.delete(prj);
    if (!x) return;
    try { if (isOpen(prj)) send('projectChanged', { prj, state: stateOf(prj), devices: x.devices && [...x.devices] }); } catch { }
  }

  const listens = (prj) => { try { return !!wanted(prj); } catch { return true; } };
  const resolve = (devices) => { try { return typeof devices === 'function' ? devices() : devices; } catch { return null; } };

  return {
    note(prj, devices) {
      if (closed || !listens(prj)) return;
      const ids = resolve(devices);
      let x = pending.get(prj);
      if (!x) {
        x = { devices: new Set(), timer: setTimeout(() => flush(prj), waitMs) };
        x.timer.unref?.();
        pending.set(prj, x);
      }
      if (!Array.isArray(ids)) x.devices = null;
      else if (x.devices) for (const id of ids) x.devices.add(id);
    },
    close() {
      closed = true;
      for (const x of pending.values()) clearTimeout(x.timer);
      pending.clear();
    },
  };
}
