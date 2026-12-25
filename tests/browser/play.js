// Dev tool: drive a running session by hand, frame by frame.  const P = await import('/tests/browser/play.js')
export const S = () => window.__app.session;
export function freeze() { const s = S(); if (!s.__u) { s.__u = s.update.bind(s); s.update = () => {}; } return s; }
export function step(sec, until) { const s = freeze(); for (let i = 0; i < sec * 60; i++) { s.__u(1 / 60); if (until && until(s)) return i / 60; } return sec; }
export function key(code, down = true) { window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true })); }
export const tap = c => { key(c); key(c, false); };
export const btn = t => [...document.querySelectorAll('#ui button')].find(b => b.textContent.trim().startsWith(t));
export const wait = ms => new Promise(r => setTimeout(r, ms));
export async function start(name) { window.__errs = []; window.addEventListener('error', e => window.__errs.push(e.message)); tap('Enter'); await wait(300); btn(name).click(); await wait(300); }
