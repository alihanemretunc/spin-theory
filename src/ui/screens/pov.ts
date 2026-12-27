// Pro Rally: pick a real rally, watch it through the player's eyes, then play it yourself. A prototype next to the rest of the game.

import { btn, h, screens, segmented } from '../dom';
import { app } from '../../app';
import { sfx } from '../../audio/sfx';
import { PovSession } from '../../pov/session';
import { PovGame, SPEEDS } from '../../pov/game';
import { RawRally, Rally, loadRallies } from '../../pov/rally';
import { showBeat } from './beat';

let list: RawRally[] | null = null, now: PovSession | null = null;
const KEY = 'spin-theory-pov';
const store: { speed: number; best: Record<string, number> } = (() => { try { return { speed: 0, best: {}, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { speed: 0, best: {} }; } })();
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* storage unavailable */ } };
const pct = (i: number) => `${Math.round(SPEEDS[i] * 100)}%`;

export async function showProRally() {
  now?.dispose(); now = null; list ??= (await loadRallies()).sort((a, b) => b.shots.length - a.shots.length); app.startDemo();
  const cards = list.map((raw, i) => {
    const seats = ([1, 0] as const).map(s => new Rally(raw, s)).sort((a, b) => +b.won - +a.won), top = Math.max(...raw.shots.map(s => Math.hypot(...s.v))) * 3.6, last = seats[0].end, best = store.best[raw.id];
    return h('div', { class: 'pov-card' },
      h('div', { class: 'pov-num' }, String(i + 1)),
      h('div', { class: 'pov-info' }, h('b', null, raw.title ?? 'A real rally'), h('span', null, `${raw.event ?? ''} · ${raw.shots.length} shots in ${last.toFixed(1)} s · fastest ball ${Math.round(top)} km/h${best !== undefined ? ` · your best: ${pct(best)} speed` : ''}`),
        h('a', { href: `https://www.youtube.com/watch?v=${raw.id}&t=${Math.max(0, raw.start - 1)}s`, target: '_blank', rel: 'noopener' }, 'the original on YouTube')),
      ...seats.map(r => btn(r.won ? 'Be the winner' : 'Be the loser', () => play(i, r.seat, 'watch', true), { sub: `${r.mine} ${r.mine === 1 ? 'ball' : 'balls'} to play${r.hands[0] < 0 ? ' · left-handed' : ''}`, cls: r.won ? 'primary' : '' })));
  });
  const el = h('div', { class: 'screen overlay' }, h('div', { class: 'panel pov-panel' },
    h('div', { class: 'panel-head' }, h('h1', null, 'First-person rallies', h('span', { class: 'pov-tag' }, 'PROTOTYPE')), btn('Back', () => void showBeat(), { cls: 'ghost', hotkey: 'Esc' })),
    h('p', { class: 'note' }, 'Real points from WTT Champions matches, seen through the eyes of a player. First you watch, then it is your turn. Hit where the pro hit and the real rally goes on; choose something else and the opponent answers live.'),
    h('div', { class: 'pov-speed' }, h('span', null, 'Speed'), segmented(SPEEDS.map((_, i) => ({ value: i, label: pct(i) })), store.speed, v => { store.speed = v; keep(); }), h('span', { class: 'note' }, 'Slow speeds show the spin and the pro\'s target. At 100% you are on your own.')),
    h('div', { class: 'pov-list' }, ...cards),
    h('p', { class: 'note' }, 'Ball, spin and body data: ', h('a', { href: 'https://nimsi123.github.io/tt4d/', target: '_blank', rel: 'noopener' }, 'TT4D (ACM MM 2026)'), ', measured from match videos, adapted, CC BY-NC-SA 4.0, non-commercial use only. Racket angles are worked out from the ball.')));
  screens.show({ el, onKey: e => { if (e.code === 'Escape') { void showBeat(); return true; } return false; } });
}

function play(i: number, seat: 0 | 1, mode: 'watch' | 'play', then = false) {
  now?.dispose(); screens.show(null as never); sfx.ensure();
  const r = new Rally(list![i], seat);
  now = new PovSession(app.hudRoot, r, mode, SPEEDS[store.speed], { onPause: () => pause(i, seat, mode, then), onEnd: g => { if (mode === 'watch' && then) play(i, seat, 'play'); else end(i, seat, mode, g); } });
}
function leave() { now?.dispose(); now = null; void showProRally(); }
function pause(i: number, seat: 0 | 1, mode: 'watch' | 'play', then: boolean) {
  const s = now!; s.setPaused(true); const go = () => { screens.show(null as never); s.setPaused(false); };
  screens.show({ el: h('div', { class: 'screen overlay' }, h('div', { class: 'panel narrow' }, h('h1', null, 'Paused'), h('div', { class: 'menu-list' }, btn('Continue', go, { cls: 'big primary' }), mode === 'watch' && then ? btn('Skip to my turn', () => play(i, seat, 'play'), { cls: 'big' }) : btn('Restart', () => play(i, seat, mode, then), { cls: 'big' }), btn('All rallies', leave, { cls: 'big' })))), onKey: e => { if (e.code === 'Escape') { go(); return true; } return false; } });
}
function end(i: number, seat: 0 | 1, mode: 'watch' | 'play', g: PovGame) {
  const s = g.summary(), all = s.same >= s.mine && s.mine > 0, good = g.won || all, up = store.speed < SPEEDS.length - 1, id = list![i].id;
  if (mode === 'play' && good) { store.best[id] = Math.max(store.best[id] ?? 0, store.speed); keep(); }
  const line = (a: string, b: string) => h('div', { class: 'pov-line' }, h('span', null, a), h('b', null, b));
  const el = h('div', { class: 'screen overlay' }, h('div', { class: 'panel narrow' },
    h('h1', null, mode === 'watch' ? 'That was the real point' : g.won ? 'You won the point' : 'Point lost'), h('p', { class: 'note' }, g.text),
    mode === 'play' ? h('div', { class: 'pov-stats' }, line('Balls played like the pro', `${s.same} of ${s.mine}`), s.timing !== null ? line('Average timing error', `${Math.round(s.timing)} ms`) : null, s.dist !== null ? line('Distance from the pro\'s spots', `${Math.round(s.dist * 100)} cm`) : null, line('Speed', pct(store.speed))) : null,
    h('div', { class: 'menu-list' },
      mode === 'play' && good && up ? btn(`Faster: ${pct(store.speed + 1)}`, () => { store.speed++; keep(); play(i, seat, 'play'); }, { cls: 'big primary' }) : null,
      btn(mode === 'watch' ? 'My turn' : 'Again', () => play(i, seat, 'play'), { cls: `big ${mode === 'play' && good && up ? '' : 'primary'}` }),
      mode === 'play' && !good && store.speed > 0 ? btn(`Slower: ${pct(store.speed - 1)}`, () => { store.speed--; keep(); play(i, seat, 'play'); }, { cls: 'big' }) : null,
      btn('Watch the real rally', () => play(i, seat, 'watch'), { cls: 'big' }), btn('Be the other player', () => play(i, (1 - seat) as 0 | 1, 'watch', true), { cls: 'big' }), btn('All rallies', leave, { cls: 'big' }))));
  screens.show({ el, onKey: e => { if (e.code === 'Escape') { leave(); return true; } return false; } });
}
/** for tests in the browser */
export const povSession = () => now;
