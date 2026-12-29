# Handoff: everything needed to continue working on Spin Theory

State: 29 December 2026. Live at https://alihanemretunc.github.io/spin-theory/ . Every push to `main` runs all tests and deploys (`.github/workflows/pages.yml`).

## Product rules (from the owner's feedback; do not break them)
1. **No input, no action.** The player never walks, swings, prepares or bounces by itself, in any mode (`tests/still.test.ts`). Pressing a hit key includes the last step into the ball. Between points the engine puts players in position.
2. **Easy to play, same rhythm.** Easy is the default. Balance is measured with simulated people (`tests/people.ts`, `tests/playability.*`), not guessed.
3. **The pointer decides the exact landing spot**, on or off the table; hold = power with a visible meter; 86 %+ is wild.
4. **Laws of Table Tennis only.** A point is decided only by what the ball does. `tests/umpire.test.ts` re-judges rallies independently. Every point says why it ended (`explainPoint`).
5. **All matches are best of 5** (`MATCH_FORMAT` in career.ts, `FORMAT` in menu.ts).
6. Technique model: Ma Long. Forehand about 175° shoulder turn, backhand hip drive from the free to the racket side (`tests/anatomy.test.ts`). Training model: Ti Long.
7. Men only for now; shorts below the knee. Coach Henrik Lindqvist, analyst Selim Aydın.
8. Sounds are real CC0 recordings, the umpire a recorded American English male voice. No menu music at all (the owner rejected two versions). Never use broadcast audio. New third-party downloads need the owner's OK.

## Map of the code
- `src/engine/` headless, deterministic, 240 Hz. `match.ts` (phases, referee, swings; `Athlete.help` = control assists, `intent` = render-only preparation, `still` = no idle motion), `physics.ts`, `stroke.ts` (trajectory solver; `anywhere` lets a shot come down off the table; speeds, scatter), `ai.ts` (opponent, `planReturn`, `chooseStroke`, options level / pace / gentle), `human.ts` (`HumanController`: guided = easy/normal, pro = manual; `HELP`, `POWER`, `aimedStroke`, `practise` for drills, cues), `rules.ts`.
- `src/render/` `technique.ts` (key positions of every stroke and serve), `motion.ts` (curves per joint channel, kinetic chain, IK, joint limits, body collision, feet), `human.ts` (skinned model), `character.ts`, `view.ts` (camera, reticle, table zones).
- `src/game/` `session.ts` (engine + view + HUD + sound), `drills.ts` (DrillRun, Feed, FeederController), `routines.ts` (training partner and patterns: drives, topspin vs block, 1-1, 2-2, Falkenberg, pivot, random, two-step, third ball), `tutorial.ts` (lesson), `career.ts`, `roster.ts`, `h2h.ts`, `state.ts` (save, `ASSIST_PRESETS`, `PACE`, `GENTLE`), `analytics.ts`, `story.ts`.
- `src/ui/` `input.ts`, `hud.ts` (prompt, power meter and ring), `screens/*` (menu, prematch, career, training, academy, spinlab, postmatch, tutorial).
- `src/audio/` `sfx.ts` (ball clips layered by impact and rubber, hall echo), `clips.ts` + `clips/*.wav`, `umpire.ts` + `public/voice/*.mp3` (made by `tools/voice/record.mjs` with the Kokoro voice am_michael).

## Working on it
- `npm run dev` (port 5199). Dev tools for the browser console: `tests/browser/filmstrip.js` (`strip({stroke, wing, nth, offs})` renders a stroke frame by frame: the way to judge motion), `tests/browser/play.js` (freeze / step a match, keys, mouse), `tests/browser/driver.js` (plays a career).
- A hidden browser pane draws no frames: step the session by hand. After an edit Vite serves modules with `?t=`; importing one by plain URL gives a second instance.
- `MOTION_DIAG=1 npx vitest run tests/bodyphysics.test.ts` lists motion faults by stroke. Change a key position, then run anatomy + bodyphysics + motion tests and look at a filmstrip.
- Full check: `npx vitest run`, `npx tsc --noEmit`, `npm run build`. Commit to `main` and push; then confirm the live bundle.

## Lessons learned
- Which foot starts matters: `runFeet` picks it from the stance (feet together = the leading foot steps out, wide = the trailing foot closes, a foot in the air carries on). `filmstrip.run({ keys: [[time, dir, dz], ...] })` films taps and turns.
- A body looks like a robot when the trunk is rigid while the legs move. motion.ts "what makes a body look alive": trunk on a spring (lean into starts, swing on when braking), arm swing, weight shift, breathing, small stroke variations, personal habits (seeded). Contact never varies.
- Celebration: `MatchEngine.celebrate(who)` (key G, pad Y), once per point won, the next point waits; `Motion.cheerW` drives pose, fist and face (`HumanModel.face(fierce, blink)`); `filmstrip.cheer()` films it. Computer players celebrate only big points.
- Audience claps must stay barely audible: `CLAP_GAIN` in sfx.ts. The clapping is a CC0 recording (`src/audio/clips/audience.mp3`), normalised on load.
- Running is a rhythm, not a reaction: `runFeet` in motion.ts drives a side-step (trailing foot closes, hop, leading foot opens) above 0.6 m/s; error-based steps are only for standing. Speed is capped at 4.3 m/s. `filmstrip.run({dir, dz, hold})` shows it, `tests/footwork.test.ts` guards it (stance, crossing, hip height, sliding).
- The hand is described by shoulder angles and wrist angles, never by points in space: straight-line blends push arms through the body.
- Elbow directions are relative to the chest. Local frames are left-handed: do cross products in world space.
- The net needs 2 cm more clearance than the ball centre suggests; hard shots need a lower clearance or the solver slows them down.
- A rally may take minutes: never add time limits. Opponents tire instead (`steady` grows after the fifth shot; `gentle` makes beginner mistakes).
- Scratch vectors in motion.ts are shared: check for aliasing first when a pose looks impossible.

## Rally Beat (main short-term direction since 2026-12-27)
The owner's idea: an arcade rhythm game "where the platform is the table" (Sayonara Wild Hearts, Geometry Dash). Career, quick match, training etc. stay for now. Decisions by the owner: electronic beat made by us (only inside levels), camera behind the player, real match names as facts, original anime characters.
- Facts about the data: TT4D holds only WTT live streams, **no Olympics, World Championships or Smashes**; the best are WTT Champions 2022-2024 (150 rallies fetched by byte range out of the 57 GB zip). Many videos are youth or women's matches: check title and chapters before using one. The first published 7 rallies contained 4 youth ones; they were removed.
- Pipeline of the levels: `tools/pov/extract.py` (pickles -> raw.json, known playing hands) -> `tools/pov/fit.mjs` (ball physics per shot, run in 4 parts) -> `tools/beat/strokes.py` (stroke library) -> `tools/beat/level.mjs fits strokes out part/parts` (list `LEVELS`; links real shots into one rally, balances left and right, half-beat grid) -> `tools/beat/join.mjs` (index.json). 450 rallies were fetched in total with the owner's OK. Names of Contender matches were read from the scoreboard in the video; most long rallies in the data are women's matches, so always check.
- **v3 (29 December 2026, owner's feedback on v2: no hall, "surreal / hyper-realistic" worlds, faces and bodies far better, at least 20 matches, "determined but not greedy" from the Risale-i Nur).** His choices: realistic people; Blender and free models; the message "felt, not preached", source named on the page "The idea".
- Worlds and people are made in Blender without its window: `tools/blender/README.md` says how, with sources, licences and lessons. `place.ts` shows a world: two states (start and end of the step) x front (sharp) and all around (small), blended by `growth` from a focus point; players and table are reflected live where the ground mirrors. `drift.ts` = what floats in the air. Level i is in world `i / 4` and grows from state `i % 4` to the next.
- `hero.ts` draws people from `data/people.bin/json` on the bones of `render/human.ts` (skin with light under it, cloth with kit colours by position, strands of hair, real eyes, five moods). `cast.ts` = colours, `tools/blender/cast.json` = faces. Look at them with `/tests/browser/hero.html` (`sheet([{id, view, mood, full, dist}])`), the ball close-up with `/tests/browser/macro.html`.
- Speed: measured on the GTX 1650 at 1920x1080: 11-12 ms per picture (`beatplay.cost`), `beatplay.hitch` finds single slow pictures. People further away use a coarser net (`detail` < 1), teeth are drawn only in an open mouth, `stage.ts` steps down on slow computers (fewer points, then no mirror, then no glow). `World.body` = the thing that grows, so that tree and moon swell instead of fading.
- **Patience** (`rules.ts`): `growth` rises with every ball met in time; pressing before the ball is in reach, or clearly early, is a `rush` (world loses colour, growth -3.5 %, no heart lost); a miss takes no growth away. The result shows one sentence (`word` in `story.ts`; `HASTE` if hurried). No daily rewards, no locked levels, a gentle "enough for today" after 40 minutes. Do not add anything that pulls at the player.
- Sound choice "Hands and wood" (`Music` with `bare`): claps, steps and knocks, no instruments, for players who prefer that for religious or other reasons.
- Runtime: `level.ts` data, `dancer.ts` movement (`hold` = nobody moves before the serve), `rules.ts` headless rules (every start and restart is a serve by the opponent after 4 beats: `serveT`, `first`, `opening`; `refill` = go on from here, `again` = after a pause), `music.ts`, `stage.ts` picture and effects, `macro.ts` close-up of ball and sponge, `memory.ts` memories (people only, seen in the sky beside the focus), `poses.ts` hand-made poses, `theatre.ts` story scenes and menu picture (in the worlds), `play.ts` loop, `story.ts`, `ui/screens/beat.ts`.
- Contact: the *picture* time (`warp` in play.ts) bends to the key: early keys pull ball and racket together, late ones wait; body, racket and ball stand still together for 2-3 pictures at the exact touch (`holdT`), then sling out. The song clock never bends.
- Time: the audio clock leads (`Clock`), song time = heard time; key events use their own time stamp. The count starts only after 5 smooth pictures (`warm`); "Try again" reuses the hall (`begin`). `Arena.takeover` lets the stage draw instead of the arena.
- Tests: `tests/beat.test.ts` (levels, difficulty, movement limits, fair starts), `tests/hero.test.ts` (faces, bones, story). Browser: `beatplay.js` (`set`, reload, `go`, `to`, `sheet`, `tour`, `cost`, `contact`), `contrast.js` (`audit()` of any menu). 
- Ideas next: online leaderboard, more matches, boss phrases, a level editor from any fitted match, calibration screen.

## Pro Rally (prototype, first person)
Real pro points through a player's eyes: watch, then play. While you hit about where the pro hit (same kind of shot, within 45 cm) the real rally goes on; otherwise the opponent answers live through the normal engine. The body moves by itself here (a wish of this mode only); when, what and where are the player's.
- Data: TT4D (arXiv 2605.01234, github.com/Nimsi123/tt4d), now 8 rallies of men's WTT Champions matches. Code licence CC BY-NC-SA 4.0, dataset licence not stated. The owner decided on 2026-12-27 to publish the converted sample for non-commercial use, with credit (`src/pov/data/README.md`, in-game note). **If the game is ever sold, remove `src/pov/data/` or get the authors' permission first.** Without data the menu entry disappears.
- `tools/pov/extract.py` (reads the pickles without running code in them) -> `raw.json` -> `tools/pov/fit.mjs` (see Rally Beat). Opened from the Rally Beat menu.
- `src/pov/rally.ts` data and seats, `body.ts` joints -> pose (racket face from the change of speed and spin; bodies are shifted up to 55 cm because the tracker misplaces them), `game.ts` rules (headless), `session.ts` 3D and camera, `ui/screens/pov.ts` menus. Tests: `tests/pov.test.ts`; films: `tests/browser/pov.js`, `povplay.js`.
- Limits: serves start at the contact (the data has no toss), serve spin is weakly measured, racket angles are derived, not measured.

## Known limits and ideas
- Faces and fingers in the classic modes are simple close up; applause and the swing whoosh are still synthesised; penholders are animated with a shakehand grip.
- The expedite rule (Law 2.15) is not implemented. No touch controls for phones.
- A better sound source exists but its server was offline: the TT Sounds dataset of the University of Tübingen (10 rackets incl. long / short pimples and anti, CC BY-NC 4.0, github.com/cogsys-tuebingen/tt_sounds).
- The private claude.ai copy of the game is an old version.
