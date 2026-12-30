export function attachSearchOnView(doc, search) {
  const onChange = () => { if (doc.visibilityState === 'visible') Promise.resolve(search()).catch(() => {}); };
  doc.addEventListener('visibilitychange', onChange);
  return () => doc.removeEventListener('visibilitychange', onChange);
}
