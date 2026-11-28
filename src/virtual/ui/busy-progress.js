import { createCatalogAddProgress } from './bridge/editor-ui.mjs';

export async function withProgress({ title, label, text }, work, host = document.body) {
  const progress = createCatalogAddProgress(host, { title, labels: [label], cancellable: false });
  progress.start(0, text);
  let result;
  try {
    result = await work();
  } catch (err) {
    progress.destroy();
    throw err;
  }
  progress.ok(0);
  await progress.finish();
  return result;
}
