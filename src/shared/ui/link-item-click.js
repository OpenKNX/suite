export function bindLinkItemClick(sp, open, select) {
  sp.addEventListener('click', (e) => {
    if (e.shiftKey) return;
    e.stopPropagation();
    select?.();
    open(e.ctrlKey || e.metaKey ? { split: true } : undefined);
  });
  sp.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
  sp.addEventListener('auxclick', (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    e.stopPropagation();
    select?.();
    open({ split: true });
  });
}
