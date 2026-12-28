# How the people and the worlds of Rally Beat are made

Everything runs in Blender 5.2 without its window. Put the raw material into one working folder and copy these scripts to `<folder>/work`:

| Folder | What | From | Licence |
|---|---|---|---|
| `app/` | Blender 5.2.6, Windows zip | blender.org | GPL (the tool only) |
| `vit/Vitruvian/` | character.zip v2.0.1 | github.com/seenbuklee/CharMorph-Vitruvian | CC0 |
| `mhx/clothes/` | shoes02 (running shoes by punkduck) | files.makehumancommunity.org | CC BY |
| `sky/*.hdr`, `models/*` | belfast_sunset_puresky, qwantani_night_puresky; namaqualand_cliff_02, rock_face_01, mountainside, coast_line_01, dead_tree_trunk_02 | polyhaven.com | CC0 |

Run with `blender -b --factory-startup -Y -P work/<script>.py -- <arguments>` from the working folder (`-Y` = never run code stored in a downloaded file).

**People**
1. `reduce.py` thins the full model for arms and legs. `strands.py` reads hair, brows and lashes as lines. `tex.py -- face` and `tex.py -- body` make the skin maps.
2. `cloth.py` moves the model into the pose of our skeleton (`warp.py`), then drapes shorts and shirt over it with a cloth simulation.
3. `people.py` shapes everyone's face from `cast.json` and writes `game/people.bin` and `people.json`. Copy them to `src/beat/data`.

The unclothed body is never exported: only head, forearms, hands and shins.

**Worlds**
- `worlds.py -- <world> <state 0..4> <out.png> view 640 16` = a quick look from the player's place.
- `all.sh <folder>` renders all 25 states (front sharp, all around small), about 1.5 hours on a 6-core processor. `webp.py -- <src/beat/data/worlds>` converts them.

**Lessons**
- `faces.npy` of the character has mixed directions; take the faces from `char.blend`.
- Bone weights stored as bytes must add up to exactly 255, or points drop by millimetres.
- Things that stand upright closer than about 20 m lean in a panorama when the camera moves. Keep the near ground flat.
