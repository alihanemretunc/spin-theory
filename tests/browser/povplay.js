// Dev tool: plays Pro Rally in the page, frame by frame.  const Q = await import('/tests/browser/povplay.js'); await Q.go({ card: 1, winner: true })
const W = ms => new Promise(r => setTimeout(r, ms)), B = t => [...document.querySelectorAll('#ui button')].filter(b => b.textContent.trim().startsWith(t));
export let S = null; const gl = () => document.getElementById('gl');
export async function go(o = {}) {
  const { card = 1, winner = true, watch = false, speed = 0 } = o; window.__errs ??= (addEventListener('error', e => window.__errs.push(e.message)), []);
  localStorage.setItem('spin-theory-pov', JSON.stringify({ speed, best: {} }));
  if (!B('Pro Rally').length) throw Error('open the main menu first'); B('Pro Rally')[0].click(); await W(700);
  [...document.querySelectorAll('.pov-card')][card].querySelectorAll('button')[winner ? 0 : 1].click(); await W(200);
  const url = performance.getEntriesByType('resource').map(e => e.name).filter(n => n.includes('screens/pov')).pop(), PV = await import(url); S = () => PV.povSession();
  if (!watch) { dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true })); await W(150); B('Skip')[0].click(); await W(150); }
}
export function step(sec, until) { const s = S(); if (!s.__f) { s.__f = s.frame.bind(s); s.frame = () => {}; } for (let i = 0; i < sec * 60; i++) { s.__f(1 / 60); if (until && until(s)) break; } window.__app.arena.render(); return +s.game.t.toFixed(3); }
export const aim = (x, z) => { const nx = x / 1.25, ny = (-z - 0.15) / 1.35 - 0.45; gl().dispatchEvent(new MouseEvent('mousemove', { clientX: (nx + 1) / 2 * innerWidth, clientY: (1 - ny) / 2 * innerHeight, bubbles: true })); };
export const click = b => gl().dispatchEvent(new MouseEvent('mousedown', { button: b, bubbles: true }));
/** play the next ball like the pro; stops `after` seconds (real) after the click */
export function like(after = 0.3, off = 0) { step(20, s => s.game.phase === 'end' || (s.game.due !== null && s.game.due < 0.012 - off)); const n = S().game.next; if (!n?.land) return 'nothing'; aim(n.land.x, n.land.z); click(n.kind === 'attack' ? 0 : 2); step(after); return S().game.results.length; }
