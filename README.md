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
| Hit | Click exactly where the ball should land. Point off the table and it goes out. Or use ← ↑ → for left, middle and right. |
| Power | Hold the button or key. The bar and the ring around the pointer show it: a tap is a controlled ball, a long hold a hard one, and in the red zone the shot goes wild. |
| Play it safe | ↓ or right click for a soft return |
| Special shots | F smash, R drive, Q flick, E chop, C lob |
| Serve | Click where the serve should land, short or long, or use ← ↑ →. Spin 1–6, technique V. |
| Camera / timeout / pause | Tab / T / Esc |

Nothing happens without you: the player only moves and swings when you press something. Hit any time after your opponent does; the game times the swing and picks the stroke that fits. Every point ends with a line that says what happened, and a rally is only ever decided by what the ball does (ITTF Laws 2.07–2.10).

Difficulty levels:
- **Easy** (default): slower ball (62%), softer opponents, opponents who miss now and then, and a large margin for error.
- **Normal**: the same keys, a faster ball (72%) and less help.
- **Pro**: everything by hand at real speed. WASD moves, the mouse aims, and each stroke has its key (left button loop, right button push, Space block, R drive, Q flick, F smash, E chop, C lob). You set the timing and the racket angle (mouse wheel).

Gamepads work too.

Press **G** after a point you won to celebrate it (gamepad: Y).

## What's inside

- **Rally Beat.** Play the great rallies shot for shot: 20 levels built from real men's matches (Ma Long – Assar, Jorgić – Boll, Fan Zhendong – Lin Yun-Ju, Dang Qiu – Félix Lebrun and more) in five surreal worlds: a tree in still water, a wheat field under floating millstones, stairs into the clouds, a gate alone in the dunes, a night with a moon you could touch. Each world begins bare and grows while you play, but only for balls met in their own time. Grab too early and it withers a little; miss, and what has grown stays. Realistic players moved by measured pro strokes, four difficulty levels, and an optional sound with hands and wood instead of music.
- **First-person rallies (prototype, inside Rally Beat).** Real points through a player's eyes.
- **Career.** Create a player and climb the world ranking across Club, Regional, Contender, Star, Champions and Masters events, up to the World Circuit Finals.
  - Your rival, Kai Varga, plays you with a Thompson-sampling bandit. It keeps Beta posteriors for which placements and serves beat *you*, and it keeps them between matches.
  - The **Rival Dossier** shows what Kai has learned about you so far.
- **Before every match.** The head-to-head record with past results, and both players' blades and rubbers (inverted, short pimples, long pimples, anti-spin) with advice on how to play against them. The equipment stays visible under the scoreboard.
- **Training Center.** A real table session, with a partner who keeps the rally going and slowly raises the pace:
  - Basics: forehand and backhand drives, forehand and backhand topspin against block, push rally
  - Footwork: 1 backhand – 1 forehand, 2-2, Falkenberg, pivot forehand, random topspin
  - Attack: backspin then topspin, serve and third ball, forehand and backhand loop against heavy backspin, counter-pressure
  - Serve and read: serve targets with a dispersion plot, spin reading with a confusion matrix
- **Umpire.** A recorded American English voice calls the score after every point, server first. All matches are best of 5.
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
  - The trunk does the work: about 175° of shoulder turn on the forehand topspin, and on the backhand the hips drive from the free side to the racket side.
  - Hips, shoulders, arm and wrist follow each other like a kinetic chain, and the racket is fastest at the moment it meets the ball.
  - Body physics: the elbow, forearm and wrist stay within human range, and arms and racket cannot pass through the body or the table.
  - Real side-step footwork (the trailing foot closes, the leading foot opens, never crossing), step-ins for short balls and a split step as the opponent strikes.
- **Real ball sound.** Recorded racket hits and bounces, layered by how hard the ball is struck, coloured by rubber type and blade, and placed in an arena.
- **Post-match analytics.** Win-probability timeline, serve and receive splits, rally-length distribution, landing heatmaps and spin-read error.

Working on the code? Start with [docs/HANDOFF.md](docs/HANDOFF.md).

## Tests

```
npx vitest run
```

The tests cover:
- physics, stroke solving, rules and match flow; an independent umpire re-judges hundreds of rallies from the raw ball events and must agree with the game on every one
- aiming: 1,452 targets on and around the table, and real clicks from the controller to the landing spot
- the player does nothing without input, in every mode
- every training exercise, played by a simulated player
- career logic, and AI-vs-AI balance across playing styles and ratings
- the player model and motion: the racket meets the ball, feet stay planted, no arm inside the body (measured on the real skinned surface), joints within human range
- difficulty: simulated beginners with human reaction times play whole matches on Easy and Normal, and one completes the lesson

`npm run test` needs about half a minute. `npm run build` writes the desktop build to `dist/`.

## Rally data

Rally Beat and the first-person rallies use adapted data from [TT4D](https://nimsi123.github.io/tt4d/) (ACM Multimedia 2026), for non-commercial use only; see [src/pov/data/README.md](src/pov/data/README.md).

## Picture credits

- People in Rally Beat: [Vitruvian](https://github.com/seenbuklee/CharMorph-Vitruvian) by Sean Buckley, Olaf Delgado-Friedrichs and others (CC0), reshaped into our own characters. Running shoes by punkduck, MakeHuman community (CC BY 4.0), recoloured.
- Worlds: modelled and rendered for this game in [Blender](https://www.blender.org) with skies, rocks and bark from [Poly Haven](https://polyhaven.com) (CC0).
- How they are made: [tools/blender](tools/blender/README.md).

## Sound credits

The umpire's lines were recorded with the open-source [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) voice (Apache 2.0), see `tools/voice/record.mjs`.

The ball sounds and the audience are recordings on freesound.org, all released under Creative Commons 0:
- [ping pong.wav](https://freesound.org/people/bruno.auzet/sounds/529788/) by bruno.auzet
- [Table Tennis Volley.wav](https://freesound.org/people/cribbler/sounds/376508/) by cribbler
- [ping pong ball](https://freesound.org/people/DigPro120/sounds/859918/) by DigPro120
- [Medium Crowd Clapping 6](https://freesound.org/people/jentlemen/sounds/432333/) by jentlemen (the audience)
