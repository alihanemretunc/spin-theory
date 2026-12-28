# How we build this game

For a beginner director (you) and an AI that does most of the hands-on work (Claude).

## Who does what

| You | Claude |
|---|---|
| Decide what the game should feel like | Turn that into two or three concrete options |
| Say yes or no to pictures and to how a hit feels | Write code, build 3D scenes, run tests, measure speed |
| Play, and watch other people play | Read the feedback, find the cause, fix it |
| Choose what to leave out | Say honestly what is weak, unfinished or untested |

An AI cannot feel a hit, hear whether a sound is good, or tell whether a face touches you. It can measure and it can look at still pictures. So your eyes and hands are not a formality at the end; they are the missing half of the team.

## The seven stages, in order

1. **One sentence.** What is this game? Ours: *"You play real rallies of great players; patience makes the world bloom, greed makes it fade."* Anything that does not serve the sentence waits.
2. **Grey box.** Ugly shapes, right feel. If hitting a grey ball is not fun, no picture will save it. (Done: you liked the feel of v1 and v2.)
3. **Look test.** One still picture that shows the final quality, before anything is built. Changing a picture costs an hour; changing twenty levels costs weeks. **We skipped this in v2, and that is why you got twenty small things you did not like instead of one picture you could reject.**
4. **One finished level (a "vertical slice").** One rally with final player, final place, final sound, final menu. Not a wide demo: a small piece at full quality.
5. **Gate.** You and three friends play it. We continue only if it is good. If not, we go back to stage 3 or 4, never forward.
6. **Production.** Only now the other levels, made with the same recipe.
7. **Polish and release.** The last fifth of the work takes as long as the rest: timing, transitions, loading, menus, bugs.

## Rules that experienced teams follow

- **Use the right tool for the right job.** Code is good at rules, timing and movement. Faces, bodies and landscapes belong in a 3D program (Blender, free), starting from a professionally sculpted model, not from formulas. Trying to write a face in code was the shortcut that made our faces weak.
- **Reference first.** Before making anything, collect 10-20 pictures or clips of what "good" looks like and say what is good about each one. Never copy one; learn from many.
- **One change, one question.** Change one thing, look, decide. Ten changes at once teach nothing.
- **Compare side by side.** Old next to new, ours next to the reference, same size. Memory flatters.
- **Judge it where it is seen.** A face is judged at game distance and in the close-up, moving, not only in a nice portrait.
- **Fix the biggest weakness first**, not the easiest one.
- **Watch, do not explain.** When a friend plays, stay silent. Where they get stuck is the bug.
- **Keep a budget.** Our picture must be ready in 16 ms on a GTX 1650. Beauty that stutters is not beauty.
- **Save every working version.** Everything is in Git, so we can be brave: any experiment can be thrown away.
- **Write decisions down.** `docs/HANDOFF.md` holds them; the AI forgets, the document does not.
- **Know every licence** before a file enters the project.
- **Cut.** Twenty good levels beat a hundred average ones; five excellent ones beat twenty.

## How to give me feedback that works

Weak: "Make the faces better." Strong: *"In the close-up after the point, his nose is flat and his hair looks like plastic. I want it closer to this picture, because of the skin light."*

1. **Where** (which level, which second; a screenshot is best)
2. **What** you see, and what you expected
3. **A reference** you like, and *what* in it you like
4. **How much it matters:** stops me playing / bothers me / small

## A learning path beside the project (2-3 hours a week)

| Weeks | Learn | Do for the game |
|---|---|---|
| 1-2 | Moving around in Blender, light and camera | Open one of our worlds, change the light, send me your favourite |
| 3-4 | Composition, colour, reference boards | Collect the pictures for the next world |
| 5-6 | Materials and simple modelling | Make one object yourself: a bench, a water jug, a racket case |
| 7-8 | Watching players | Watch five friends play in silence and write down every hesitation |
| 9+ | Reading code a little | Change one number (camera, hit pause) and feel the difference |
