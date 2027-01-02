export function createMcpAccessClient({ call }) {
  return {
    get: () => call('GET', 'mcp-access', undefined, { background: true }),
    patch: (change) => call('PATCH', 'mcp-access', change),
  };
}
