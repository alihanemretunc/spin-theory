// Dev tool: finds text that is hard to read. Text colour against the colours stacked behind it; see-through layers are
// tested against a dark and a bright picture behind them, the worse one counts.  (await import('/tests/browser/contrast.js')).audit()
const rgb = s => { const m = s.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; return { c: m.slice(0, 3), a: m[3] ?? 1 }; }, over = (t, b) => t.c.map((v, i) => v * t.a + b[i] * (1 - t.a));
const lum = c => { const f = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; }, ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export function audit(root = document.getElementById('ui')) {
  const bad = new Map(); let n = 0; for (const el of root.querySelectorAll('*')) { const t = [...el.childNodes].filter(q => q.nodeType === 3).map(q => q.textContent.trim()).join(' '); if (!t) continue; const r = el.getBoundingClientRect(), s = getComputedStyle(el); if (!r.width || s.visibility === 'hidden' || el.closest('[disabled]')) continue; n++;
    const layers = []; let op = 1; for (let e = el; e && e !== document.body; e = e.parentElement) { const q = getComputedStyle(e); op *= +q.opacity; const b = rgb(q.backgroundColor); if (b.a > 0) layers.push(b); if (q.backgroundImage.includes('gradient')) { const cs = q.backgroundImage.match(/rgba?\([^)]+\)/g); if (cs) layers.push(rgb(cs[0])); } if (b.a === 1) break; }
    let worst = 99; for (const base of [[10, 12, 20], [205, 200, 190]]) { let bg = base; for (const l of [...layers].reverse()) bg = over(l, bg); const f = rgb(s.color); f.a *= op; worst = Math.min(worst, ratio(over(f, bg), bg)); }
    const size = parseFloat(s.fontSize), big = size >= 24 || (size >= 18.6 && +s.fontWeight >= 700); if (worst < (big ? 3 : 4.5) || size < 12.5) { const k = (el.className || el.tagName) + '|' + s.color; if (!bad.has(k)) bad.set(k, `${worst.toFixed(1)}:1 ${size}px "${t.slice(0, 34)}" .${el.className || el.tagName}`); } }
  return { texts: n, bad: [...bad.values()] };
}
