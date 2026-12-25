// Pre-match presentation: who plays, the head-to-head record, and what both players hold in their hands.

import { h, btn, screens } from '../dom';
import { save } from '../../game/state';
import { headToHead } from '../../game/h2h';
import { SessionConfig } from '../../game/session';
import { AthleteProfile, RUBBER_TYPE_LABEL, STYLE_INFO, Rubber } from '../../engine/types';
import { RUBBER_ADVICE } from '../../engine/equipment';
import { flag } from '../hud';

const typeTag = (r: Rubber) => h('span', { class: `rub-type ${r.type}` }, RUBBER_TYPE_LABEL[r.type]);

/** Blade and rubbers of both players, side by side. */
export function equipmentTable(me: AthleteProfile, opp: AthleteProfile): HTMLElement {
  const rub = (r: Rubber) => h('td', null, h('div', null, r.name), typeTag(r));
  const line = (label: string, a: HTMLElement, b: HTMLElement) => h('tr', null, a, h('th', null, label), b);
  const cell = (t: string, sub: string) => h('td', null, h('div', null, t), h('span', { class: 'note' }, sub));
  return h('table', { class: 'equip-table' }, h('tbody', null,
    line('Blade', cell(me.blade.name, me.blade.blurb), cell(opp.blade.name, opp.blade.blurb)),
    line('Forehand rubber', rub(me.fh), rub(opp.fh)),
    line('Backhand rubber', rub(me.bh), rub(opp.bh))));
}

/** How to play against the rubbers on the other side of the net. */
export function rubberAdvice(opp: AthleteProfile): HTMLElement[] {
  const seen = new Map<string, string[]>();
  for (const [side, r] of [['forehand', opp.fh], ['backhand', opp.bh]] as const) seen.set(r.type, [...(seen.get(r.type) ?? []), side]);
  return [...seen].map(([t, sides]) => h('div', { class: 'insight tip' }, h('div', { class: 'ins-title' }, `${RUBBER_TYPE_LABEL[t as Rubber['type']]} on the ${sides.join(' and ')}`), h('div', { class: 'ins-text' }, RUBBER_ADVICE[t as Rubber['type']])));
}

export function showPreMatch(cfg: SessionConfig, start: () => void, back?: () => void) {
  const { me, opp } = cfg, H = headToHead(save, opp.id), total = H.w + H.l;
  const card = (p: AthleteProfile, cls: string) => h('div', { class: `pre-player ${cls}` }, flag(p.nation), h('div', { class: 'pre-name' }, p.name),
    h('div', { class: 'note' }, `${p.nation} · age ${p.age} · rating ${p.rating}`), h('div', { class: 'note' }, `${p.hand === 1 ? 'Right' : 'Left'}-handed ${p.grip} · ${STYLE_INFO[p.style].name}`));
  const pct = total ? (H.w / total) * 100 : 50;
  const el = h('div', { class: 'screen panel-screen' }, h('div', { class: 'panel wide prematch' },
    h('div', { class: 'panel-head' }, h('div', null, h('div', { class: 'hub-week' }, 'NEXT MATCH'), h('h1', null, cfg.title)),
      h('div', { class: 'head-actions' }, back ? btn('Back', back, { cls: 'ghost', hotkey: 'Esc' }) : null, btn('Start match', start, { cls: 'primary', hotkey: 'Enter' }))),
    h('div', { class: 'scroll pm-body' },
      h('div', { class: 'pre-top' }, card(me, 'me'),
        h('div', { class: 'pre-h2h' }, h('div', { class: 'hud-label' }, 'HEAD TO HEAD'), h('div', { class: 'pre-score' }, h('b', { class: 'me' }, String(H.w)), h('span', null, '–'), h('b', { class: 'opp' }, String(H.l))),
          h('div', { class: 'pre-bar' }, h('i', { style: `width:${pct}%` })), h('div', { class: 'note' }, total ? `${total} previous ${total === 1 ? 'match' : 'matches'}` : 'First meeting')),
        card(opp, 'opp')),
      h('div', { class: 'pre-grid' },
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Previous matches'),
          H.meetings.length ? h('table', { class: 'pre-list' }, h('tbody', null, ...H.meetings.slice(0, 5).map(m => h('tr', null, h('td', { class: m.won ? 'win' : 'loss' }, m.won ? 'W' : 'L'), h('td', null, h('div', null, m.score), h('span', { class: 'note' }, `${m.event} · ${m.when}`)))))) : h('p', { class: 'note' }, 'You have not played each other yet. Results will be listed here.'),
          H.pointsPlayed ? h('p', { class: 'note' }, `Games ${H.gamesWon}–${H.gamesLost} · points ${H.pointsWon}–${H.pointsPlayed - H.pointsWon} (${Math.round((H.pointsWon / H.pointsPlayed) * 100)}% won)`) : null),
        h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Blades and rubbers'), equipmentTable(me, opp), ...rubberAdvice(opp))))));
  screens.show({ el, onBack: back, onKey: e => { if (e.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) { start(); return true; } return false; } });
  requestAnimationFrame(() => requestAnimationFrame(() => el.querySelector<HTMLElement>('.btn.primary')?.focus({ preventScroll: true })));
}
