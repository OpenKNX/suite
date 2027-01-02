import { el } from './dom.js';
import { t } from './i18n.js';
import { writeClipboard } from './app-context-menu.js';

export const mcpAddress = (origin = location.origin) => `${origin}/api/mcp`;

export function copyButton(ctx, action, title, text) {
  const b = el('button', 'tool-btn icon-only', { type: 'button', 'data-action': action, title, 'aria-label': title }, el('span', 'mdi mdi-content-copy', { 'aria-hidden': 'true' }));
  b.addEventListener('click', async () => {
    if (!(await writeClipboard(text()))) ctx.setStatus?.(t('Kopieren nicht möglich – der Browser verweigert den Zugriff auf die Zwischenablage.'), true);
  });
  return b;
}
