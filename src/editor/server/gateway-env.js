import { behindGatewayFromEnv, publicPortFromEnv, gatewaySecretFromEnv } from '../../shared/server/access/gateway.js';

export function gatewayOptionsFromEnv(env) {
  if (!behindGatewayFromEnv(env)) return {};
  const opts = { behindGateway: true, publicPort: publicPortFromEnv(env), gatewaySecret: gatewaySecretFromEnv(env), insecure: /^(1|true|yes)$/i.test(String(env.OPENKNX_INSECURE ?? '').trim()) };
  delete env.OPENKNX_GATEWAY_SECRET;
  return opts;
}
