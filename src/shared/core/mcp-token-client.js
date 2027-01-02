export const MCP_TOKEN_NAME_MAX = 40;
export const MCP_TOKEN_MAX = 20;

export function createMcpTokenClient({ call }) {
  const one = (id) => `mcp-token/${encodeURIComponent(id)}`;
  return {
    list: () => call('GET', 'mcp-token', undefined, { background: true }),
    create: (name) => call('POST', 'mcp-token', { name }),
    rename: (id, name) => call('PATCH', one(id), { name }),
    revoke: (id) => call('DELETE', one(id)),
  };
}
