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

New to the game? **Learn to Play** on the main menu is a three-minute guided lesson: moving, forehand, backhand, footwork, the push and the serve.

| Action | Key |
|---|---|
| Move / sprint | WASD / Shift. You always move yourself; the footwork guide ring shows where to stand. |
| Aim | Mouse: where the ball should land on the far half |
| Loop | Left mouse button. Hold for more power. |
| Push | Right mouse button |
| Block | Space |
| Drive / counter | R |
| Flick | Q |
| Smash | F |
| Chop | E |
| Lob / fish | C |
| Racket angle (open / close) | Mouse wheel, or Z / X |
| Serve | Choose the technique with V (forehand pendulum, reverse pendulum, backhand, tomahawk), spin with 1–6 and length with Z / X. A / D choose where you stand. Press Space or click to toss, then again to strike. |
| Camera / timeout / pause | Tab / T / Esc |

Gamepads work too.

Settings has three assist levels:
- **Rookie:** footwork guide on the floor, auto-timing, exact spin read, 60% speed.
- **Club:** you read the spin yourself (with some uncertainty); footwork guide and timing assist on. 72% speed.
- **Pro:** your feet, your timing and your racket angle; spin is read only from the opponent's stroke. Real speed.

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
  - Stance, backswing, contact and follow-through keyframes for every stroke, tuned to published biomechanics (hip and shoulder turn, knee bend, racket height and face angle) and national-federation coaching material.
  - Planted feet with side-step footwork, step-ins for short balls, lunges for wide balls and a split step as the opponent strikes.
  - The racket is placed on the ball at the exact contact moment; the head stays still through the hit; the free arm balances.
  - Four serve techniques with their own stances, and a legal toss from a flat palm.
- **Post-match analytics.** Win-probability timeline, serve and receive splits, rally-length distribution, landing heatmaps and spin-read error.

## Tests

```
npx vitest run
```

87 tests cover:
- physics
- stroke solving
- rules and match flow
- career logic
- AI-vs-AI balance across playing styles and ratings
- the player model (rig, clothing coverage, triangle budget) and the motion system (racket meets the ball, feet stay planted, no broken joints)

`npm run build` writes the desktop build to `dist/`.
