// Receives the rendered loop (left then right channel, float32, 44.1 kHz) and writes it as mp3 with 0.5 s of overlap at both ends.
import http from 'http'; import fs from 'fs'; import { Mp3Encoder } from '@breezystack/lamejs';
const out = process.argv[2], SR = 44100, PAD = SR / 2;
const srv = http.createServer((q, r) => {
  r.setHeader('Access-Control-Allow-Origin', 'http://localhost:5199'); if (q.method !== 'POST') return r.end();
  const parts = []; q.on('data', d => parts.push(d)); q.on('end', () => {
    const b = Buffer.concat(parts), f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = f.length / 2;
    const ch = c => Int16Array.from({ length: n + 2 * PAD }, (_, i) => Math.max(-1, Math.min(1, f[c * n + ((i - PAD + n) % n)])) * 32767), L = ch(0), R = ch(1);
    const e = new Mp3Encoder(2, SR, 112), o = []; for (let i = 0; i < L.length; i += 1152) o.push(Buffer.from(e.encodeBuffer(L.subarray(i, i + 1152), R.subarray(i, i + 1152)))); o.push(Buffer.from(e.flush()));
    fs.writeFileSync(out, Buffer.concat(o)); r.end('written ' + fs.statSync(out).size); setTimeout(() => process.exit(0), 200);
  });
}).listen(5198, '127.0.0.1'); setTimeout(() => process.exit(1), 240000);
