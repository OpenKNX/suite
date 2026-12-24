import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const CONTINUE = 0, TEXT = 1, BINARY = 2, CLOSE = 8, PING = 9, PONG = 10;

function frame(opcode, data) {
  const mask = randomBytes(4);
  const head = data.length < 126 ? Buffer.from([0x80 | opcode, 0x80 | data.length]) : Buffer.from([0x80 | opcode, 0x80 | 126, data.length >> 8, data.length & 255]);
  const body = Buffer.from(data);
  for (let i = 0; i < body.length; i += 1) body[i] ^= mask[i % 4];
  return Buffer.concat([head, mask, body]);
}

export function openWs({
  address, port, path, onOpen = () => {}, onText = () => {}, onError = () => {}, onClose = () => {},
  closeMs = 300, maxMessage = 1024 * 1024, setTimer = setTimeout, clearTimer = clearTimeout,
}) {
  const key = randomBytes(16).toString('base64');
  let socket = null;
  let request = null;
  let silent = false;
  let dead = false;
  let closing = null;
  let closeTimer = null;
  let closed = null;
  let chunks = [];
  let size = 0;
  let need = 2;
  let parts = null;

  function destroy() {
    silent = true;
    if (dead) return;
    dead = true;
    clearTimer(closeTimer);
    socket?.destroy();
    request?.destroy();
    chunks = [];
    parts = null;
    closed?.();
  }
  const fail = (code) => { if (silent) { destroy(); return; } destroy(); onError(code); };
  const ended = () => { if (silent) { destroy(); return; } destroy(); onClose(); };
  const write = (opcode, data) => { if (!dead) socket?.write(frame(opcode, data)); };

  function handle(fin, opcode, payload) {
    if (opcode === CLOSE) {
      if (!silent) write(CLOSE, payload.subarray(0, 2));
      ended();
      return;
    }
    if (silent) return;
    if (opcode === PING) { write(PONG, payload); return; }
    if (opcode === PONG) return;
    if (opcode === CONTINUE ? !parts : parts || (opcode !== TEXT && opcode !== BINARY)) { fail('EPROTO'); return; }
    parts ??= { text: opcode === TEXT, data: [], size: 0 };
    parts.data.push(payload);
    parts.size += payload.length;
    if (parts.size > maxMessage) { fail('EPROTO'); return; }
    if (!fin) return;
    const message = parts;
    parts = null;
    if (message.text) onText(Buffer.concat(message.data).toString('utf8'));
  }

  function receive(chunk) {
    if (dead) return;
    chunks.push(chunk);
    size += chunk.length;
    if (size < need) return;
    let buffer = Buffer.concat(chunks);
    need = 2;
    while (!dead && buffer.length >= 2) {
      const opcode = buffer[0] & 15;
      const fin = (buffer[0] & 0x80) !== 0;
      let length = buffer[1] & 127;
      let at = 2;
      if (length === 126) { at = 4; if (buffer.length < at) { need = at; break; } length = buffer.readUInt16BE(2); }
      else if (length === 127) { at = 10; if (buffer.length < at) { need = at; break; } length = Number(buffer.readBigUInt64BE(2)); }
      if ((buffer[0] & 0x70) || (buffer[1] & 0x80) || length > maxMessage || (opcode >= CLOSE && (!fin || length > 125 || opcode > PONG))) { fail('EPROTO'); return; }
      if (buffer.length < at + length) { need = at + length; break; }
      const payload = buffer.subarray(at, at + length);
      buffer = buffer.subarray(at + length);
      handle(fin, opcode, payload);
    }
    chunks = buffer.length ? [buffer] : [];
    size = buffer.length;
  }

  function upgraded(res, stream, head) {
    socket = stream;
    socket.on('error', (e) => fail(e.code ?? 'ECONNRESET'));
    socket.on('end', ended);
    socket.on('close', ended);
    if (dead) { socket.destroy(); return; }
    const accept = createHash('sha1').update(`${key}${GUID}`).digest('base64');
    if (res.statusCode !== 101 || res.headers['sec-websocket-accept'] !== accept) { fail('EHANDSHAKE'); return; }
    socket.setNoDelay(true);
    socket.on('data', receive);
    onOpen();
    if (head?.length) receive(head);
  }

  try {
    request = http.request({
      host: address, port, path, agent: false,
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': key, 'Sec-WebSocket-Version': '13' },
    });
    request.on('upgrade', upgraded);
    request.on('response', () => fail('EHANDSHAKE'));
    request.on('error', (e) => fail(!e.code || e.code.startsWith('HPE_') ? 'EHANDSHAKE' : e.code));
    request.end();
  } catch {
    queueMicrotask(() => fail('EHANDSHAKE'));
  }

  return {
    send(text) {
      const data = Buffer.from(text, 'utf8');
      if (data.length > 0xffff) throw new RangeError('message too long');
      if (!silent) write(TEXT, data);
    },
    close() {
      if (dead) return Promise.resolve();
      if (closing) return closing;
      if (!socket) { destroy(); return Promise.resolve(); }
      silent = true;
      closing = new Promise((resolve) => { closed = resolve; });
      write(CLOSE, Buffer.from([0x03, 0xe8]));
      closeTimer = setTimer(destroy, closeMs);
      closeTimer?.unref?.();
      return closing;
    },
    destroy,
  };
}
