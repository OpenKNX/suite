const WORDS = '(?<!by|com)pass(?:wor[dt]|wd|phrase)?|kennwort|pwd|psk|secret|token|fdsk|schl(?:ü|ue)ssel|(?:api|wifi|wlan|net(?:work)?|tool|device|group|backbone|private)[ _-]?key';
const QUOTED = '(?:"(?:\\\\.|[^"\\\\\\r\\n])*"|\'(?:\\\\.|[^\'\\\\\\r\\n])*\')(?=[\\s,;}\\])]|$)';
const ASSIGN = new RegExp(`((?:${WORDS})["']?[ \\t]*[:=][ \\t]*)(?:${QUOTED}|[^ \\t\\r\\n][^\\r\\n]*)`, 'gi');
const FDSK = /\b(?:[A-Z2-7]{6}-){5}[A-Z2-7]{6}\b/g;

export function redactDeep(value) {
  if (typeof value === 'string') return redact(value).text;
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactDeep(v)]));
  return value;
}

export function redact(text) {
  let redacted = false;
  const mark = () => { redacted = true; return '[redacted]'; };
  const out = String(text).replace(ASSIGN, (_, head) => head + mark()).replace(FDSK, mark);
  return { text: out, redacted };
}
