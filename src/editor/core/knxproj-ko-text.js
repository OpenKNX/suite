const BOX_RE = /<ComObjectInstanceRefs\s*>([\s\S]*?)<\/ComObjectInstanceRefs>/g;
const TAG_RE = /<ComObjectInstanceRef\b(?:[^>"']|"[^"]*"|'[^']*')*>/g;
const ATTR_RE = /([ \t\r\n]+)([^\s=/>"']+)([ \t\r\n]*=[ \t\r\n]*)("[^"]*"|'[^']*')/g;
const BARE_TAG_RE = /^<ComObjectInstanceRef[ \t\r\n]+RefId[ \t\r\n]*=[ \t\r\n]*(?:"[^"]*"|'[^']*')[ \t\r\n]*\/>$/;
const DROP = '\u0000DROP\u0000';
const DROP_RE = new RegExp(`[ \\t]*${DROP}[ \\t]*(?:\\r?\\n)?`, 'g');
const WHOLE_BOX_RE = /[ \t]*\u0000BOX\u0000[ \t]*(?:\r?\n)?/g;

export function dropComInstanceTexts(text) {
  if (typeof text !== 'string' || !text.includes('<ComObjectInstanceRef')) return { text, attrs: 0, elements: 0 };
  let attrs = 0;
  let elements = 0;
  const out = text.replace(BOX_RE, (box, inner) => {
    let boxAttrs = 0;
    let boxDrops = 0;
    const cleaned = inner.replace(TAG_RE, (tag) => {
      let n = 0;
      const t = tag.replace(ATTR_RE, (all, _sp, name) => (name === 'Text' || name === 'FunctionText' ? (n++, '') : all));
      if (!n) return tag;
      boxAttrs += n;
      if (BARE_TAG_RE.test(t)) { boxDrops++; return DROP; }
      return t;
    });
    if (!boxAttrs) return box;
    attrs += boxAttrs;
    elements += boxDrops;
    const rest = cleaned.replace(new RegExp(DROP, 'g'), '');
    if (!rest.trim()) { elements++; return '\u0000BOX\u0000'; }
    return `<ComObjectInstanceRefs>${cleaned}</ComObjectInstanceRefs>`;
  });
  if (!attrs) return { text, attrs: 0, elements: 0 };
  return { text: out.replace(DROP_RE, '').replace(WHOLE_BOX_RE, ''), attrs, elements };
}
