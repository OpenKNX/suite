import { createForce as createShared } from '../../../shared/server/mcp/confirm.js';
import { tokenOf } from './lease.js';

export function createForce(options) {
  const shared = createShared(options);
  return (call) => shared({ ...call, tokenId: tokenOf()?.id ?? null });
}
