import { openTunnelLink, TunnelError } from './tunnel-link.mjs';
import { openRoutingLink } from './routing-link.mjs';
import { openSharedLink } from './shared-link.mjs';

export function openLink({ target, secureAccess = null, routingKey = null, routingOpen = null, reserved = null, share = null, ...rest } = {}) {
  if (!target) return Promise.reject(new TunnelError('none'));
  if (target.kind === 'routing') return openRoutingLink({ target, routingKey, routingOpen, reserved, ...rest });
  const shared = share?.();
  if (shared) return openSharedLink(shared, { target, secureAccess, signal: rest.signal });
  return openTunnelLink({ target, secureAccess, ...rest });
}
