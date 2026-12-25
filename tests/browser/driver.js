// Automated play-through driver for the dev build. Load in the page with:
//   await import('/tests/browser/driver.js')
window.__errs ??= []; window.__log ??= [];
if (!window.__hooked) {
  window.__hooked = true;
  window.addEventListener('error', e => window.__errs.push('ERR ' + e.message + ' @' + e.filename + ':' + e.lineno));
  window.addEventListener('unhandledrejection', e => window.__errs.push('REJ ' + String(e.reason?.stack || e.reason).slice(0, 400)));
  const oe = console.error; console.error = (...a) => { window.__errs.push('CE ' + a.map(x => String(x?.stack || x)).join(' ').slice(0, 400)); oe(...a); };
}
window.__autoHuman = true;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const btnBy = txt => [...document.querySelectorAll('#ui button')].find(b => b.textContent.trim().startsWith(txt) && !b.disabled);

window.__drive = async (ms, opts = {}) => {
  const t0 = performance.now();
  const st = window.__game.state; const a = window.__app;
  let steps = 0, last = '', same = 0;
  while (performance.now() - t0 < ms) {
    steps++;
    const s = a.session;
    if (s && !s.cfg.demo) {
      if (s.paused) { window.__log.push('paused?'); s.setPaused(false); }
      for (let j = 0; j < 300 && a.session === s; j++) s.update(1 / 60);
      await sleep(0);
      continue;
    }
    const scr = document.querySelector('#ui .screen');
    if (!scr) { await sleep(20); continue; }
    const sig = scr.innerText.slice(0, 160);
    if (sig === last) { if (++same > 60) { window.__log.push('STUCK ' + sig.replace(/\n/g, ' ')); return 'stuck'; } } else { same = 0; last = sig; }
    const c = st.save.career;
    if (scr.classList.contains('dialogue')) {
      const t = scr.querySelector('.dlg-title')?.textContent;
      const tag = 'scene: ' + t + ' W' + c.week;
      if (t && !window.__log.includes(tag)) window.__log.push(tag);
      scr.click();
    } else if (scr.querySelector('.prematch')) { btnBy('Start match').click();
    } else if (scr.querySelector('.hub')) {
      if (opts.stopAtHub) return 'hub';
      if (opts.untilWeek && c.week >= opts.untilWeek) return 'week reached';
      if (opts.spend) {
        // spend attribute points like a player would: always raise the weakest of the key attributes
        const keys = ['forehand', 'backhand', 'footwork', 'receive', 'serve', 'spin', 'control', 'mental', 'power', 'stamina'];
        for (let guard = 0; guard < 200; guard++) {
          const k = keys.slice().sort((a, b) => c.player.attrs[a] - c.player.attrs[b])[0];
          if (!window.__game.career.spendPoint(c, k)) break;
        }
      }
      if (opts.stopAtRank && window.__game.career.playerRank(c) <= opts.stopAtRank) return 'rank reached';
      let b = btnBy('Enter tournament');
      if (b && c.energy >= (opts.minEnergy ?? 30)) { window.__log.push(`W${c.week} S${c.season} enter ${document.querySelector('.ev-name')?.textContent} E${Math.round(c.energy)} R${c.player.rating} rank#${window.__game.career.playerRank(c)}`); b.click(); }
      else { b = btnBy('Skip event & rest') || btnBy('Rest'); b.click(); }
    } else if (scr.querySelector('.tour-grid')) {
      const pm = window.__game.career.playerMatch(c.tournament);
      const simBtn = btnBy('Simulate');
      const useSim = opts.sim && simBtn && !simBtn.disabled && !(opts.playVs && pm && opts.playVs.includes(pm.opp));
      const b = (useSim ? btnBy('Simulate') : btnBy('Play match')) || btnBy('Continue');
      if (!b) { window.__log.push('tournament: no button'); return 'stuck'; }
      if (pm && !useSim) window.__log.push(`  play vs ${pm.opp}`);
      b.click();
    } else if (scr.querySelector('.result-panel')) {
      window.__log.push('result: ' + scr.querySelector('h1').textContent + ' | ' + scr.querySelector('.stat-grid').innerText.replace(/\n/g, ' ') + ' | ' + scr.querySelector('.note').textContent);
      btnBy('Continue').click();
    } else if (btnBy('Continue')) {
      const ex = scr.querySelector('.career-reward')?.innerText.replace(/\n/g, ' ');
      window.__log.push('  post: ' + ex);
      btnBy('Continue').click();
    } else { window.__log.push('unknown screen ' + scr.className + ' ' + scr.innerText.slice(0, 80)); return 'unknown'; }
    await sleep(opts.sim ? 2 : 10);
  }
  return window.__summary();
};

window.__summary = () => {
  const c = window.__game.state.save.career;
  if (!c) return null;
  return { week: c.week, season: c.season, rating: c.player.rating, level: c.level, xp: c.xp, attrPts: c.attrPoints, money: c.money, energy: Math.round(c.energy), matches: c.matchLog.length,
    rank: window.__game.career.playerRank(c), points: window.__game.career.playerPoints(c), kai: c.h2h.kai, kaiRating: window.__game.career.ratingOf(c, 'kai'), flags: Object.keys(c.flags).join(','), brainMatches: c.rivalBrain.matches, tournament: c.tournament?.name ?? null };
};
export {};
