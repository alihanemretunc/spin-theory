// Rally Beat: choosing a level, the story, playing and the result.

import * as THREE from 'three';
import { btn, clear, h, screens, segmented, slider, toggle } from '../dom';
import { app } from '../../app';
import { sfx } from '../../audio/sfx';
import { AnimeHead, CAST, Mood } from '../../beat/anime';
import { Level, LevelInfo, loadIndex, loadLevel } from '../../beat/level';
import { BeatPlay } from '../../beat/play';
import { MODES, Run } from '../../beat/rules';
import { KEY_COLOR, KEY_GLYPH, THEMES } from '../../beat/stage';
import { CHAPTERS, Line, PROLOGUE } from '../../beat/story';
import { showMainMenu } from './menu';
import { showProRally } from './pov';

const KEY = 'spin-theory-beat', ORDER = 'DCBAS';
interface Store { mode: number; best: Record<string, { score: number; rank: string }>; seen: Record<string, boolean>; music: number; offset: number; story: boolean; lite: boolean }
const store: Store = (() => { const d: Store = { mode: 0, best: {}, seen: {}, music: 0.55, offset: 0, story: true, lite: false }; try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return d; } })();
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* storage unavailable */ } };
let index: LevelInfo[] | null = null, now: BeatPlay | null = null, at = 0;
const cache = new Map<string, Level>();

/** portraits: every head and mood painted once on a small canvas of its own */
const pics = new Map<string, string>();
export function portrait(who: string, mood: Mood): string {
  const k = who + mood; if (pics.has(k)) return pics.get(k)!;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(360, 360); const s = new THREE.Scene(), c = CAST[who]; s.add(new THREE.HemisphereLight('#fff', '#b9a6d8', 1.7)); const d = new THREE.DirectionalLight('#fff', 2); d.position.set(1.4, 1.6, 2); s.add(d); const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 10); cam.position.set(0.3, 0.03, 0.88); cam.lookAt(0, 0.022, 0);
  for (const m of ['calm', 'fierce', 'shout', 'smile', 'hurt'] as Mood[]) { const hd = new AnimeHead(c); hd.setMood(m); hd.update(new THREE.Vector3(), new THREE.Quaternion(), 0); hd.group.rotation.y = 0.12; const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.2, 16), new THREE.MeshToonMaterial({ color: new THREE.Color(c.skin).multiplyScalar(0.86) })), body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 12), new THREE.MeshToonMaterial({ color: c.shirt })); neck.position.y = -0.18; body.position.y = -0.4; body.scale.set(1.15, 0.95, 0.7); s.add(hd.group, neck, body); r.render(s, cam); pics.set(who + m, r.domElement.toDataURL('image/webp', 0.9)); s.remove(hd.group, neck, body); hd.dispose(); }
  r.dispose(); r.forceContextLoss(); return pics.get(k)!;
}

export async function showBeat() {
  now?.dispose(); now = null; index ??= await loadIndex(); app.startDemo(); at = Math.min(at, index.length - 1);
  const stagePic = h('div', { class: 'rb-foe' }), info = h('div', { class: 'rb-info' }), list = h('div', { class: 'rb-list' });
  const draw = () => {
    const l = index![at], ch = CHAPTERS.find(c => c.id === l.id)!, th = THEMES[l.id], b = store.best[l.id + ':' + MODES[store.mode].id]; el.style.setProperty('--a', th.a); el.style.setProperty('--b', th.b); el.style.setProperty('--top', th.top); el.style.setProperty('--mid', th.mid); el.style.setProperty('--low', th.low);
    clear(stagePic); stagePic.append(h('img', { src: portrait(ch.foe, 'fierce'), alt: CAST[ch.foe].name })); clear(info);
    info.append(h('small', null, `CHAPTER ${at + 1}`), h('h2', null, ch.name), h('p', { class: 'rb-match' }, h('b', null, l.a), ' vs ', h('b', null, l.b)), h('p', null, `${l.event} · ${l.round}`), h('p', { class: 'rb-dim' }, `${l.real} real shots, linked into one endless rally of ${Math.round(l.beats * 60 / l.bpm / MODES[store.mode].speed)} seconds. The real players hit at ${l.tempo} beats a minute; you play at ${Math.round(l.bpm * MODES[store.mode].speed)}.`),
      h('p', { class: 'rb-dim' }, 'Watch the original: ', ...l.videos.slice(0, 2).map(([id, s], i) => h('a', { href: `https://www.youtube.com/watch?v=${id}&t=${s - 2}s`, target: '_blank', rel: 'noopener' }, i ? ' second match' : 'WTT on YouTube'))), h('div', { class: 'rb-best' }, b ? [h('span', { class: `rb-rank r${b.rank}` }, b.rank), ` best ${b.score.toLocaleString('en-US')}`] : 'not cleared yet'),
      btn('Play', () => void start(at), { cls: 'big primary rb-play' }), h('p', { class: 'rb-dim' }, MODES[store.mode].text));
    clear(list); index!.forEach((q, i) => { const c = CHAPTERS.find(x => x.id === q.id)!, bb = store.best[q.id + ':' + MODES[store.mode].id], t = THEMES[q.id]; const x = h('button', { class: `rb-card ${i === at ? 'on' : ''}`, style: `--a:${t.a};--b:${t.b}` }, h('i', null, String(i + 1)), h('span', null, h('b', null, c.name), h('small', null, `${q.a.split(' ').pop()} – ${q.b.split(' ')[1] ?? q.b}`)), h('em', { class: bb ? 'r' + bb.rank : '' }, bb?.rank ?? '')); x.addEventListener('click', () => { if (at === i) void start(i); else { at = i; sfx.ui('move'); draw(); } }); list.append(x); });
  };
  const keys = h('div', { class: 'rb-keys' }); const drawKeys = () => { const m = MODES[store.mode]; clear(keys); const k = (g: string, c: string, t: string) => h('span', null, h('kbd', { style: `border-color:${c};color:${c}` }, g), ' ', t); keys.append(k(KEY_GLYPH.left, KEY_COLOR.left, 'ball on the left'), k(KEY_GLYPH.right, KEY_COLOR.right, 'ball on the right')); if (m.soft) keys.append(k(KEY_GLYPH.down, KEY_COLOR.down, 'soft touch')); if (m.power) keys.append(k(KEY_GLYPH.up, KEY_COLOR.up, 'power shot')); if (m.hop) keys.append(k('Space', KEY_COLOR.hop, 'split step, as they hit')); keys.append(h('span', { class: 'rb-dim' }, 'A D S W work too. On a phone: tap the left or right half.')); };
  const el = h('div', { class: 'screen rb-menu' }, h('div', { class: 'rb-bg' }), stagePic,
    h('div', { class: 'rb-head' }, h('div', { class: 'rb-logo' }, 'RALLY', h('span', null, 'BEAT')), h('p', null, 'Keep a real rally alive. Every hit is a beat, every beat is yours.'), btn('Back', () => showMainMenu(), { cls: 'ghost', hotkey: 'Esc' })), list, info,
    h('div', { class: 'rb-foot' }, h('div', { class: 'rb-row' }, h('span', null, 'Difficulty'), segmented(MODES.map((m, i) => ({ value: i, label: m.label })), store.mode, v => { store.mode = v; keep(); draw(); drawKeys(); })), keys,
      h('div', { class: 'rb-row small' }, h('span', null, 'Music'), slider(0, 1, 0.05, store.music, v => { store.music = v; keep(); }, v => `${Math.round(v * 100)}%`), h('span', null, 'Hits feel late or early?'), slider(-0.15, 0.15, 0.01, store.offset, v => { store.offset = v; keep(); }, v => `${v > 0 ? '+' : ''}${Math.round(v * 1000)} ms`), h('span', null, 'Story'), toggle(store.story, v => { store.story = v; keep(); }), h('span', null, 'Simple graphics'), toggle(store.lite, v => { store.lite = v; keep(); }), btn('First-person rallies', () => void showProRally(), { cls: 'ghost' })),
      h('p', { class: 'rb-credit' }, 'Shots and movement: ', h('a', { href: 'https://nimsi123.github.io/tt4d/', target: '_blank', rel: 'noopener' }, 'TT4D (ACM MM 2026)'), ', measured from WTT broadcasts, adapted, CC BY-NC-SA 4.0, non-commercial. The characters are inventions, not portraits of the players. Not connected with WTT or ITTF.')));
  draw(); drawKeys(); screens.show({ el, onKey: e => { if (e.code === 'Escape') { showMainMenu(); return true; } const t = e.target as HTMLElement; if ((e.code === 'ArrowDown' || e.code === 'ArrowUp') && t.tagName !== 'INPUT') { at = (at + (e.code === 'ArrowDown' ? 1 : index!.length - 1)) % index!.length; sfx.ui('move'); draw(); return true; } if (e.code === 'Enter' && !t.closest('.rb-foot,.rb-head')) { void start(at); return true; } return false; } });
}

/** a conversation; `done` when it is over */
function talk(lines: Line[], id: string, done: () => void) {
  let i = 0; const L = h('img', { class: 'l' }), R = h('img', { class: 'r' }), name = h('b'), text = h('p'), th = THEMES[id]; let timer = 0;
  const el = h('div', { class: 'screen rb-talk', style: `--a:${th.a};--b:${th.b};--top:${th.top};--mid:${th.mid};--low:${th.low}` }, h('div', { class: 'rb-bg' }), L, R, h('div', { class: 'rb-box' }, name, text, h('small', null, 'Click or Enter · Esc skips')));
  const show = () => { const q = lines[i], mine = q.who === 'aren', img = mine ? L : R; img.src = portrait(q.who, q.mood); img.classList.add('in'); L.classList.toggle('dim', !mine); R.classList.toggle('dim', mine); name.textContent = CAST[q.who].name; text.textContent = ''; let n = 0; clearInterval(timer); timer = window.setInterval(() => { n += 2; text.textContent = q.text.slice(0, n); if (n >= q.text.length) clearInterval(timer); }, 24); };
  const next = () => { if (text.textContent !== lines[i].text) { clearInterval(timer); text.textContent = lines[i].text; return; } sfx.ui('move'); if (++i >= lines.length) { clearInterval(timer); done(); } else show(); };
  el.addEventListener('click', next); screens.show({ el, onKey: e => { if (e.code === 'Escape') { clearInterval(timer); done(); return true; } if (e.code === 'Enter' || e.code === 'Space') { next(); return true; } return false; } }); show();
}

async function start(i: number) {
  const id = index![i].id, ch = CHAPTERS.find(c => c.id === id)!; at = i; sfx.ensure(); if (!cache.has(id)) cache.set(id, await loadLevel(id)); const go = () => play(i);
  if (store.story && !store.seen[id]) { store.seen[id] = true; const first = !store.seen.prologue; store.seen.prologue = true; keep(); talk([...(first ? PROLOGUE : []), ...ch.before], id, go); } else go();
}
function play(i: number) {
  const id = index![i].id, ch = CHAPTERS.find(c => c.id === id)!; now?.dispose(); screens.show(null); app.endSession();
  now = new BeatPlay(app.hudRoot, cache.get(id)!, MODES[store.mode], CAST[ch.foe], { music: store.music, offset: store.offset, lite: store.lite }, { onEnd: (r, won) => finish(i, r, won), onPause: () => pause(i) });
}
function pause(i: number) {
  const p = now!; if (p.paused) return; p.setPaused(true); const go = () => { screens.show(null); p.setPaused(false); };
  screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel narrow' }, h('h1', null, 'Paused'), h('div', { class: 'menu-list' }, btn('Continue', go, { cls: 'big primary' }), btn('Restart', () => play(i), { cls: 'big' }), btn('All levels', () => void showBeat(), { cls: 'big' })))), onKey: e => { if (e.code === 'Escape') { go(); return true; } return false; } });
}
function finish(i: number, r: Run, won: boolean) {
  const id = index![i].id, ch = CHAPTERS.find(c => c.id === id)!, k = id + ':' + MODES[store.mode].id, old = store.best[k], better = won && (!old || r.score > old.score); if (won) { store.best[k] = { score: Math.max(r.score, old?.score ?? 0), rank: old && ORDER.indexOf(old.rank) > ORDER.indexOf(r.rank) ? old.rank : r.rank }; keep(); }
  const card = () => {
    const c = r.count, line = (a: string, b: string | number) => h('div', { class: 'pov-line' }, h('span', null, a), h('b', null, String(b))), done = r.L.raw.phrases.length ? Math.round(Math.min(1, r.t / r.L.end) * 100) : 0;
    screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel narrow rb-result' }, won ? h('div', { class: `rb-rank big r${r.rank}` }, r.rank) : null, h('h1', null, won ? ch.name : 'The song broke off'), h('p', { class: 'note' }, won ? (better && old ? 'New best score' : `${r.L.raw.a} vs ${r.L.raw.b}`) : `You came ${done}% of the way.`),
      h('div', { class: 'pov-stats' }, line('Score', r.score.toLocaleString('en-US')), line('Longest streak', r.best), line('Perfect · great · ok', `${c.perfect} · ${c.great} · ${c.ok}`), line('Missed', c.miss + c.wrong), line('Accuracy', `${Math.round(r.accuracy * 100)}%`)),
      h('div', { class: 'menu-list' }, won && i + 1 < index!.length ? btn(`Next: ${CHAPTERS.find(x => x.id === index![i + 1].id)!.name}`, () => { now?.dispose(); now = null; void start(i + 1); }, { cls: 'big primary' }) : null, btn(won ? 'Again' : 'Try again', () => play(i), { cls: `big ${won && i + 1 < index!.length ? '' : 'primary'}` }), won && store.mode < MODES.length - 1 ? btn(`Harder: ${MODES[store.mode + 1].label}`, () => { store.mode++; keep(); play(i); }, { cls: 'big' }) : null, !won && store.mode > 0 ? btn(`Easier: ${MODES[store.mode - 1].label}`, () => { store.mode--; keep(); play(i); }, { cls: 'big' }) : null, btn('All levels', () => void showBeat(), { cls: 'big' })))), onKey: e => { if (e.code === 'Escape') { void showBeat(); return true; } return false; } });
  };
  if (won && store.story && !store.seen[id + ':after']) { store.seen[id + ':after'] = true; keep(); talk(ch.after, id, card); } else card();
}
/** for tests in the browser */
export const beatPlay = () => now;
