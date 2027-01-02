import { ToolError, toolResult, resultTextBytes } from './protocol.js';

export const PAGE_DEFAULT = 100;
export const PAGE_MAX = 500;
export const COM_PAGE_DEFAULT = 50;
export const COM_PAGE_MAX = 200;
export const RESULT_MAX_BYTES = 48 * 1024;

export const pagingProps = (def = PAGE_DEFAULT, max = PAGE_MAX) => ({
  limit: { type: 'integer', minimum: 1, maximum: max, description: `Maximum number of entries in this page (default ${def}, maximum ${max}). Large entries may shorten the page; continue with next_cursor.` },
  cursor: { type: 'string', pattern: '^[0-9]{1,9}$', description: 'Opaque cursor from next_cursor of the previous page. Omit for the first page.' },
});
export const PAGING_PROPS = pagingProps();

function window({ limit, cursor } = {}, { def = PAGE_DEFAULT, max = PAGE_MAX } = {}) {
  const n = limit === undefined ? def : limit;
  if (!Number.isInteger(n) || n < 1 || n > max) throw new ToolError(`Invalid arguments: limit must be an integer from 1 to ${max}.`);
  let start = 0;
  if (cursor !== undefined) {
    if (typeof cursor !== 'string' || !/^[0-9]{1,9}$/.test(cursor)) throw new ToolError('Invalid arguments: cursor must be a value of next_cursor.');
    start = Number(cursor);
  }
  return { start, n };
}

function slice(list, start, n) {
  const items = list.slice(start, start + n);
  const end = start + items.length;
  return { items, total: list.length, next_cursor: end < list.length ? String(end) : null };
}

export function pageOf(list, args = {}, opts = {}) {
  const { start, n } = window(args, opts);
  return slice(list, start, n);
}

export function fitPage(list, args, build, { def, max, maxBytes = RESULT_MAX_BYTES, source = '' } = {}) {
  const { start, n: wanted } = window(args, { def, max });
  let n = wanted;
  let page = slice(list, start, n);
  let data = build(page);
  while (page.items.length > 1) {
    const bytes = resultTextBytes(toolResult({ data, untrusted: true, source }));
    if (bytes <= maxBytes) break;
    n = Math.max(1, Math.min(page.items.length - 1, Math.floor((page.items.length * maxBytes * 0.9) / bytes)));
    page = slice(list, start, n);
    data = build(page);
  }
  return data;
}
