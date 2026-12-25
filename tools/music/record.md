# Rendering the menu music
1. `npm run dev`, then in the browser console: `const m = await import('/tools/music/score.ts'); const b = await m.renderMusic(44100);`
2. Send both channels to `encode.mjs` (it listens on 127.0.0.1:5198 and writes the mp3):
   `await fetch('http://127.0.0.1:5198', { method: 'POST', body: new Blob([b.getChannelData(0), b.getChannelData(1)]) })`
3. `encode.mjs` needs `@breezystack/lamejs`; run it from a folder that has it: `node encode.mjs <out.mp3>`
