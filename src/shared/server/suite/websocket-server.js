import http from 'node:http';
import crypto from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PENDING = 1024 * 1024;
const CONTINUATION = 0, TEXT = 1, BINARY = 2, CLOSE = 8, PING = 9, PONG = 10;
const NONE = Buffer.alloc(0);

export function refuseUpgrade(socket, status, text = http.STATUS_CODES[status], headers = {}) {
  socket.on('error', () => {});
  if (!socket.writable) { socket.destroy(); return; }
  const body = Buffer.from(text);
  const lines = Object.entries({ 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', ...headers, 'Content-Length': body.length, Connection: 'close' });
  socket.write(`HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\n${lines.map(([k, v]) => `${k}: ${v}\r\n`).join('')}\r\n`);
  socket.write(body);
  socket.destroySoon();
}

function frameOf(opcode, payload = NONE) {
  const n = payload.length;
  const head = Buffer.alloc(n < 126 ? 2 : n < 65536 ? 4 : 10);
  head[0] = 0x80 | opcode;
  if (n < 126) head[1] = n;
  else if (n < 65536) { head[1] = 126; head.writeUInt16BE(n, 2); } else { head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, payload]);
}
const codeOf = (code) => { const b = Buffer.alloc(2); b.writeUInt16BE(code); return b; };
const codeAllowed = (c) => (c >= 1000 && c <= 1014 && c !== 1004 && c !== 1005 && c !== 1006) || (c >= 3000 && c <= 4999);
const violation = (code) => Object.assign(new Error('websocket'), { closeCode: code });
function textOf(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { throw violation(1007); }
}

export function acceptWebSocket(req, socket, head, { maxMessage = 4096, onText = () => {}, onPong = () => {}, onClose = () => {}, closeMs = 1000 } = {}) {
  const h = req.headers;
  const names = (value) => String(value ?? '').toLowerCase().split(',').map((s) => s.trim());
  const key = String(h['sec-websocket-key'] ?? '');
  if (req.method !== 'GET' || !names(h.upgrade).includes('websocket') || !names(h.connection).includes('upgrade') || !/^[A-Za-z0-9+/]{22}==$/.test(key)) { refuseUpgrade(socket, 400); return null; }
  if (h['sec-websocket-version'] !== '13') { refuseUpgrade(socket, 426, undefined, { 'Sec-WebSocket-Version': '13' }); return null; }

  let closing = false;
  let timer = null;
  let buffer = NONE;
  let parts = null;
  let size = 0;

  function finish() {
    if (closing) return false;
    closing = true;
    buffer = NONE;
    parts = null;
    onClose();
    return true;
  }
  function send(bytes) {
    if (closing || !socket.writable) return;
    socket.write(bytes);
    if (socket.writableLength > MAX_PENDING) destroy();
  }
  function shut(payload) {
    if (closing) return;
    if (socket.writable) socket.end(frameOf(CLOSE, payload));
    timer = setTimeout(() => socket.destroy(), closeMs);
    finish();
  }
  function destroy() {
    socket.destroy();
    finish();
  }

  function control(opcode, payload) {
    if (opcode === PING) return send(frameOf(PONG, payload));
    if (opcode === PONG) return onPong();
    if (payload.length === 0) return shut(NONE);
    if (payload.length === 1 || !codeAllowed(payload.readUInt16BE(0))) throw violation(1002);
    textOf(payload.subarray(2));
    return shut(payload.subarray(0, 2));
  }
  function next() {
    if (buffer.length < 2) return false;
    const fin = (buffer[0] & 0x80) !== 0;
    const opcode = buffer[0] & 0x0f;
    let length = buffer[1] & 0x7f;
    if ((buffer[0] & 0x70) !== 0 || (buffer[1] & 0x80) === 0) throw violation(1002);
    if (opcode >= CLOSE) { if (opcode > PONG || !fin || length > 125) throw violation(1002); }
    else if (opcode === BINARY) throw violation(1003);
    else if (opcode > BINARY || (opcode === CONTINUATION) !== (parts !== null)) throw violation(1002);
    let at = 2;
    if (length === 126) { if (buffer.length < 4) return false; length = buffer.readUInt16BE(2); at = 4; }
    else if (length === 127) { if (buffer.length < 10) return false; length = Number(buffer.readBigUInt64BE(2)); at = 10; }
    if (opcode < CLOSE && size + length > maxMessage) throw violation(1009);
    if (buffer.length < at + 4 + length) return false;
    const mask = buffer.subarray(at, at + 4);
    const payload = Buffer.from(buffer.subarray(at + 4, at + 4 + length));
    for (let i = 0; i < length; i++) payload[i] ^= mask[i & 3];
    buffer = buffer.subarray(at + 4 + length);
    if (opcode >= CLOSE) { control(opcode, payload); return true; }
    parts ??= [];
    if (length) parts.push(payload);
    size += length;
    if (fin) {
      const bytes = Buffer.concat(parts);
      parts = null;
      size = 0;
      onText(textOf(bytes));
    }
    return true;
  }
  function read(chunk) {
    if (closing) return;
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
    try { while (!closing && next()); } catch (e) { shut(codeOf(e?.closeCode ?? 1011)); }
  }

  socket.setTimeout(0);
  socket.setNoDelay(true);
  socket.on('error', () => {});
  socket.on('close', () => { clearTimeout(timer); finish(); });
  socket.on('end', destroy);
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(key + GUID).digest('base64')}\r\n\r\n`);
  if (head?.length) socket.unshift(head);
  socket.on('data', read);
  if (socket.destroyed) process.nextTick(finish);

  return { sendText: (text) => send(frameOf(TEXT, Buffer.from(String(text)))), ping: () => send(frameOf(PING)), close: (code = 1000) => shut(codeOf(code)), destroy };
}
