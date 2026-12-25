// Records the umpire's lines with the open-source Kokoro voice (Apache 2.0) and writes small mp3 files.
//   npm i kokoro-js @breezystack/lamejs   (in a scratch folder; model.onnx under <models>/kokoro/onnx)
//   copy this file into that folder, then: node record.mjs <models folder> <output folder>
import fs from 'fs'; import path from 'path';
import { env } from '@huggingface/transformers'; import { KokoroTTS } from 'kokoro-js'; import { Mp3Encoder } from '@breezystack/lamejs';
const [models, out] = process.argv.slice(2);
env.allowRemoteModels = false; env.localModelPath = models + '/';
const W = ['love', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'twenty-one', 'twenty-two'];
const cap = s => s[0].toUpperCase() + s.slice(1), lines = {};
for (let a = 0; a < W.length; a++) for (let b = 0; b < W.length; b++) if ((a <= 11 && b <= 11 && a + b < 22) || (Math.min(a, b) >= 10 && Math.abs(a - b) <= 2)) lines[`${a}-${b}`] = a === b ? `${cap(W[a])}, all.` : `${cap(W[a])}, ${W[b]}.`;
Object.assign(lines, { let: 'Let.', fault: 'Fault.', game: 'Game.', match: 'Game, and match.', ends: 'Change ends.', timeout: 'Time out.', time: 'Time.' });
const tts = await KokoroTTS.from_pretrained('kokoro', { dtype: 'fp32', device: 'cpu' });
fs.mkdirSync(out, { recursive: true }); let bytes = 0, n = 0; const t0 = Date.now();
for (const [id, text] of Object.entries(lines)) {
  const a = await tts.generate(text, { voice: 'am_michael', speed: 0.98 }), x = a.audio, sr = a.sampling_rate;
  // trim silence, even out the level
  const pk = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0); let i0 = 0, i1 = x.length - 1; while (Math.abs(x[i0]) < pk * 0.02) i0++; while (Math.abs(x[i1]) < pk * 0.015) i1--;
  i0 = Math.max(0, i0 - sr * 0.02 | 0); i1 = Math.min(x.length, i1 + sr * 0.06 | 0);
  const y = x.slice(i0, i1), rms = Math.sqrt(y.reduce((s, v) => s + v * v, 0) / y.length), g = Math.min(0.95 / pk, 0.13 / rms), s = Int16Array.from(y, v => Math.max(-1, Math.min(1, v * g)) * 32767);
  const e = new Mp3Encoder(1, sr, 48), parts = []; for (let i = 0; i < s.length; i += 1152) parts.push(Buffer.from(e.encodeBuffer(s.subarray(i, i + 1152)))); parts.push(Buffer.from(e.flush()));
  const b = Buffer.concat(parts); fs.writeFileSync(path.join(out, id + '.mp3'), b); bytes += b.length; n++;
  if (n <= 3 || id === 'match') console.log(id, text, (y.length / sr).toFixed(2) + ' s', b.length);
}
console.log(`${n} lines, ${(bytes / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
