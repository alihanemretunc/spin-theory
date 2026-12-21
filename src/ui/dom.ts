// Minimal DOM toolkit for game menus: element builder, screen stack, keyboard/gamepad-style navigation.

import { sfx } from '../audio/sfx';

type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, unknown> & { class?: string; style?: string; onclick?: (e: MouseEvent) => void };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
      else if (k === 'class') el.className = String(v);
      else if (k === 'style') el.setAttribute('style', String(v));
      else if (k === 'html') el.innerHTML = String(v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, c: Child) {
  if (c === null || c === undefined || c === false) return;
  if (Array.isArray(c)) { for (const x of c) append(el, x); return; }
  el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
}

export const clear = (el: HTMLElement) => { while (el.firstChild) el.removeChild(el.firstChild); };

/** A menu button. `sub` is a small caption under the label. */
export function btn(label: string, onClick: () => void, opts: { sub?: string; cls?: string; disabled?: boolean; hotkey?: string } = {}): HTMLButtonElement {
  const b = h('button', { class: `btn ${opts.cls ?? ''}`, disabled: opts.disabled },
    h('span', { class: 'btn-label' }, label), opts.sub ? h('span', { class: 'btn-sub' }, opts.sub) : null,
    opts.hotkey ? h('kbd', null, opts.hotkey) : null);
  b.addEventListener('click', () => { if (b.disabled) return; sfx.ui('select'); onClick(); });
  b.addEventListener('mousemove', () => { if (!b.disabled && document.activeElement !== b) { b.focus({ preventScroll: true }); sfx.ui('move'); } });
  return b;
}

/** Segmented selector. */
export function segmented<T extends string | number>(options: { value: T; label: string }[], value: T, onChange: (v: T) => void): HTMLElement {
  const wrap = h('div', { class: 'seg' });
  const render = (cur: T) => {
    clear(wrap);
    for (const o of options) {
      const b = h('button', { class: `seg-item ${o.value === cur ? 'on' : ''}` }, o.label);
      b.addEventListener('click', () => { sfx.ui('move'); onChange(o.value); render(o.value); });
      wrap.appendChild(b);
    }
  };
  render(value);
  return wrap;
}

export function slider(min: number, max: number, step: number, value: number, onInput: (v: number) => void, fmt: (v: number) => string = v => String(v)): HTMLElement {
  const out = h('span', { class: 'slider-val' }, fmt(value));
  const inp = h('input', { type: 'range', min, max, step, value }) as HTMLInputElement;
  inp.addEventListener('input', () => { const v = parseFloat(inp.value); out.textContent = fmt(v); onInput(v); });
  return h('div', { class: 'slider' }, inp, out);
}

export function toggle(value: boolean, onChange: (v: boolean) => void): HTMLElement {
  const b = h('button', { class: `toggle ${value ? 'on' : ''}` }, h('span', { class: 'knob' }));
  b.addEventListener('click', () => { value = !value; b.classList.toggle('on', value); sfx.ui('move'); onChange(value); });
  return b;
}

export function row(label: string, control: HTMLElement, hint?: string): HTMLElement {
  return h('div', { class: 'row' }, h('div', { class: 'row-label' }, label, hint ? h('div', { class: 'row-hint' }, hint) : null), control);
}

export function bar(v: number, max = 100, color = 'var(--accent)'): HTMLElement {
  return h('div', { class: 'bar' }, h('div', { class: 'bar-fill', style: `width:${Math.max(0, Math.min(100, (v / max) * 100))}%;background:${color}` }));
}

// ------------------------------------------------------------------ screens

export interface Screen { el: HTMLElement; onBack?: () => void; onKey?: (e: KeyboardEvent) => boolean; destroy?: () => void; keepBackdrop?: boolean }

class ScreenManager {
  root!: HTMLElement;
  private cur: Screen | null = null;
  init(root: HTMLElement) {
    this.root = root;
    window.addEventListener('keydown', e => this.key(e));
  }
  get current() { return this.cur; }
  show(s: Screen | null) {
    if (this.cur) { this.cur.destroy?.(); this.cur.el.remove(); }
    this.cur = s;
    this.root.classList.toggle('hidden', !s);
    if (s) {
      this.root.appendChild(s.el);
      s.el.classList.add('screen-enter');
      requestAnimationFrame(() => {
        const first = s.el.querySelector<HTMLElement>('[autofocus], .btn:not([disabled])');
        first?.focus({ preventScroll: true });
      });
    }
  }
  private key(e: KeyboardEvent) {
    const s = this.cur;
    if (!s) return;
    if (s.onKey && s.onKey(e)) { e.preventDefault(); return; }
    if (e.key === 'Escape' && s.onBack) { e.preventDefault(); sfx.ui('back'); s.onBack(); return; }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      const t = e.target as HTMLElement;
      if (t && t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') return;
      if (t && t.tagName === 'INPUT' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
      e.preventDefault();
      this.moveFocus(e.key);
    }
  }
  /** spatial navigation between focusable controls */
  private moveFocus(dir: string) {
    const items = [...this.cur!.el.querySelectorAll<HTMLElement>('.btn:not([disabled]), .seg-item, .toggle, input, .card-btn, .tab')]
      .filter(el => el.offsetParent !== null);
    if (!items.length) return;
    const curEl = document.activeElement as HTMLElement;
    if (!items.includes(curEl)) { items[0].focus(); return; }
    const r0 = curEl.getBoundingClientRect();
    const cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    let best: HTMLElement | null = null, bestD = Infinity;
    for (const el of items) {
      if (el === curEl) continue;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const dx = x - cx, dy = y - cy;
      const ok = dir === 'ArrowUp' ? dy < -4 : dir === 'ArrowDown' ? dy > 4 : dir === 'ArrowLeft' ? dx < -4 : dx > 4;
      if (!ok) continue;
      const along = dir === 'ArrowUp' || dir === 'ArrowDown' ? Math.abs(dy) : Math.abs(dx);
      const across = dir === 'ArrowUp' || dir === 'ArrowDown' ? Math.abs(dx) : Math.abs(dy);
      const d = along + across * 2.2;
      if (d < bestD) { bestD = d; best = el; }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); sfx.ui('move'); }
  }
}

export const screens = new ScreenManager();

/** Toast notification in the corner. */
export function toast(text: string, kind: 'info' | 'good' | 'bad' = 'info') {
  const host = document.getElementById('toasts');
  if (!host) return;
  const t = h('div', { class: `toast ${kind}` }, text);
  host.appendChild(t);
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3200);
}

export const fmtPct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;
export const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
