import { N_ } from '../../shared/core/i18n.js';

const json = (value) => JSON.stringify(value, null, 2);
const BEARER = 'Bearer <token>';
const header = `"Authorization: ${BEARER}"`;
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const insecureRemote = (address) => { const u = new URL(address); return u.protocol === 'http:' && !LOCAL.has(u.hostname); };
const httpServer = (address) => ({ type: 'http', url: address, headers: { Authorization: BEARER } });
const AGENT_ICON = 'robot-outline';

const PROMPTS = { id: 'instructions', name: N_('Anweisungen'), icon: 'text-box-edit-outline' };
const CLAUDE = { id: 'claude', name: 'Claude', icon: AGENT_ICON, divided: true };
const CODEX = { id: 'codex', name: 'Codex', icon: AGENT_ICON };
const GEMINI = { id: 'gemini', name: 'Gemini', icon: AGENT_ICON };

export const TEMPLATE_KINDS = [
  { id: 'start', name: N_('Allgemein'), icon: 'information-outline' },
  { id: 'instructions', name: N_('Grundprompt'), icon: 'account-edit-outline', group: PROMPTS, prompt: 'base' },
  { id: 'instructions-additional', name: N_('Zusatzprompt'), icon: 'robot-outline', group: PROMPTS, prompt: 'additional' },
  {
    id: 'claude-code', name: 'Claude Code', icon: AGENT_ICON, group: CLAUDE, tab: 'Code',
    ways: [
      { title: N_('Befehl'), hint: N_('Gilt für den aktuellen Projektordner, mit --scope user für alle Projekte. Prüfen mit /mcp.'), language: 'shell',
        build: (url) => `claude mcp add --transport http openknx ${url} --header ${header}` },
      { title: N_('Datei .mcp.json im Projektordner'), language: 'json', build: (url) => json({ mcpServers: { openknx: httpServer(url) } }) },
    ],
  },
  {
    id: 'claude-desktop', name: 'Claude Desktop', icon: AGENT_ICON, group: CLAUDE, tab: 'Desktop',
    ways: [
      { title: N_('Datei claude_desktop_config.json'), hint: N_('Lokale Adressen mit Token gehen dort nur über das Hilfsprogramm mcp-remote; es braucht Node.js.'), language: 'json',
        build: (url) => json({ mcpServers: { openknx: { command: 'npx', args: ['mcp-remote', url, '--header', 'Authorization:${AUTH_HEADER}', ...(insecureRemote(url) ? ['--allow-http'] : [])], env: { AUTH_HEADER: BEARER } } } }) },
    ],
  },
  {
    id: 'vscode', name: 'VS Code', icon: AGENT_ICON,
    ways: [
      { title: N_('Datei .vscode/mcp.json'), hint: N_('VS Code fragt beim ersten Start nach dem Token.'), language: 'json',
        build: (url) => json({ inputs: [{ type: 'promptString', id: 'openknx-token', description: 'OpenKNX Token', password: true }], servers: { openknx: { type: 'http', url, headers: { Authorization: 'Bearer ${input:openknx-token}' } } } }) },
    ],
  },
  {
    id: 'codex', name: 'Codex CLI', icon: AGENT_ICON, group: CODEX, tab: 'CLI',
    ways: [
      { title: N_('Datei ~/.codex/config.toml'), hint: N_('Das Token steht in der Umgebungsvariable OPENKNX_TOKEN.'), language: 'toml',
        build: (url) => `[mcp_servers.openknx]\nurl = "${url}"\nbearer_token_env_var = "OPENKNX_TOKEN"` },
    ],
  },
  {
    id: 'gemini', name: 'Gemini CLI', icon: AGENT_ICON, group: GEMINI, tab: 'CLI',
    ways: [
      { title: N_('Befehl'), language: 'shell', build: (url) => `gemini mcp add --transport http --header ${header} openknx ${url}` },
      { title: N_('Datei ~/.gemini/settings.json'), language: 'json', build: (url) => json({ mcpServers: { openknx: { httpUrl: url, headers: { Authorization: BEARER } } } }) },
    ],
  },
];
