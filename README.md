# Spin Theory

A physics-driven table tennis game with a story career, a rival who learns how you play, and your game shown in numbers.

## Play in your browser

**https://alihanemretunc.github.io/spin-theory/**

No account or install needed. Works best in Chrome or Edge on a desktop or laptop with a keyboard and mouse; press F11 for fullscreen. Your career saves in that browser.

## Run it as a desktop app

Double-click **Play.bat** (Windows).

- **First run:** it installs dependencies and builds the game. This needs Node.js 20 or newer.
- **Every run:** it opens a fullscreen desktop window (Electron). F11 toggles fullscreen.
- **Fallback:** if the desktop window can't start, it opens the game in a borderless Microsoft Edge app window instead.

Progress saves automatically.

Every push to `main` runs the tests and redeploys the browser version (see `.github/workflows/pages.yml`).

**Development:** run `npm run dev`, then open http://localhost:5199.

## Controls

New to the game? **Learn to Play** on the main menu takes about two minutes.

Easy and Normal come down to two decisions per ball, and a prompt on the screen tells you which one is next:

| Decision | Key |
|---|---|
| Run to the ball | A / D. You run to the right spot and stop there. (W / S step in and back.) |
| Hit | ← ↑ → sends the ball left, middle or right. Or click a side of the table. |
| Play it safe | ↓ (or right click) for a soft return |
| Serve | ← ↑ → or click. Optional: spin 1–6, length Z / X, technique V. |
| Camera / timeout / pause | Tab / T / Esc |

Press any time after your opponent hits; the game chooses the stroke and times the swing. The earlier you press, the harder you hit.

Difficulty levels:
- **Easy** (default): slower ball (62%), softer opponents, a large margin for error, and a soft return if you are in place but press nothing.
- **Normal**: the same keys, a faster ball (72%) and less help.
- **Pro**: everything by hand at real speed. WASD moves, the mouse aims exactly, and each stroke has its key (left button loop, right button push, Space block, R drive, Q flick, F smash, E chop, C lob). You set the timing and the racket angle (mouse wheel).

Gamepads work too.

## What's inside

- **Career.** Create a player and climb the world ranking across Club, Regional, Contender, Star, Champions and Masters events, up to the World Circuit Finals.
  - Your rival, Kai Varga, plays you with a Thompson-sampling bandit. It keeps Beta posteriors for which placements and serves beat *you*, and it keeps them between matches.
  - The **Rival Dossier** shows what Kai has learned about you so far.
- **Training Center.** Five drills, each with a data read-out:
  - Falkenberg footwork
  - Loop vs backspin
  - Spin reading, with a confusion matrix and Cohen's κ
  - Serve accuracy, with dispersion, bias and σ
  - Counter-hitting
- **Spin Lab.** Fire a ball with any speed, angle and spin, and compare the full flight with the no-spin and no-air flights. Shows the Magnus and drag forces in g, net clearance and the bounce kick.
- **Academy.** Six sections:
  - Stroke and spin suitability heatmaps
  - Rules
  - Exact Markov-chain match mathematics (point → game → match)
  - An interactive bandit sandbox
  - ITTF Olympic and World Championship history
  - Legends
- **Players that move like players.** Each player is a skinned human model in a club shirt and below-the-knee shorts, animated by a procedural technique system instead of canned clips:
  - The topspins are modelled frame by frame on Ma Long's training footage: the long relaxed arm that drops past the back knee, the deep load, contact well in front, the racket finishing above the forehead. The other strokes and the serves follow coaching manuals and published biomechanics.
  - Hips, shoulders, arm and wrist follow each other like a kinetic chain, and the racket is fastest at the moment it meets the ball.
  - Body physics: the elbow, forearm and wrist stay within human range, and arms and racket cannot pass through the body or the table.
  - Planted feet with side-steps, step-ins for short balls and a split step as the opponent strikes.
- **Post-match analytics.** Win-probability timeline, serve and receive splits, rally-length distribution, landing heatmaps and spin-read error.

## Tests

```
npx vitest run
```

91 tests cover:
- physics, stroke solving, rules and match flow
- career logic, and AI-vs-AI balance across playing styles and ratings
- the player model and motion: the racket meets the ball, feet stay planted, no arm inside the body (measured on the real skinned surface), joints within human range
- difficulty: simulated beginners with human reaction times play whole matches on Easy and Normal, and one completes the lesson

`npm run test` needs about half a minute. `npm run build` writes the desktop build to `dist/`.
