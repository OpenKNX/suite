export function fromMainFrame(event, contents, isOwnUrl) {
  if (!contents || event.sender !== contents) return false;
  try { const frame = event.senderFrame; return !!frame && frame.parent === null && isOwnUrl(frame.url); } catch { return false; }
}
