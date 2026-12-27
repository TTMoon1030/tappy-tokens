[繁體中文](character.md)

# How Tappy was made

![Tappy in a kitchen, chopping, tossing a wok and stirring soup](images/busy.webp)

Modeled and rendered in [Blender](https://www.blender.org/) 5.3. Everything is in `art/`:

- `model.py`: the character (head, body, hands and feet merged into one continuous surface, reshaped for every frame), the iced coffee, and the small desk used in the solo clips.
- `place.py`: what every place shares: the curved counter, where Tappy stands, cut-outs, shadows, turning, and the length of each clip.
- `saucer.py`, `kitchen.py`, `office.py`: the three places. Each one only describes its furniture and how the hands move.
- `blend.sh`: queues Blender jobs, two at a time at most, so the computer stays usable.
- `render.py`: the solo clips for each state, rendered frame by frame in Cycles as PNGs with a transparent background.
- The picture on Home is two images stacked on each other, because each has its own size limit, which leaves room for high resolution. The back one is the room and never moves. The front one is the cut-out character plus whatever changes (lights, flames, the office screens), drawn live by `hooks/saucer.ts`, `hooks/kitchen.ts` and `hooks/office.ts`. The shadow Tappy casts on the counter is the difference between two renders, one with Tappy and one without.
- To add another place: extend `Place` from `place.py` in `art/` and render it, add a line to `PLACES` in `pack.cjs`, write its two layers the way `hooks/kitchen.ts` does, then add an entry to `hooks/places.ts` and to `Place` in `types`. It then shows up in Settings.
- The 40-pixel avatar isn't made here. All of it is drawn as vectors in `hooks/badge.ts`. When changing the avatar, look at it at 100% zoom and actual size, because a 2x preview is misleading.
- `pack.cjs`: compresses the PNGs to AVIF and writes them to `hooks/film/` (generated files, don't edit them by hand). The body holds still for parts of the busy loop, so whatever is the same in every one of those frames is stored only once, and each frame stores just the hands and what they hold. Which parts hold still comes from `YAW` in the Python files, passed along in the json.

At run time the mod only plays the finished images. It doesn't run any 3D. To render everything again (we use an RTX 4060):

```
blender -b --factory-startup -P render.py -- shots look           preview one frame of each state
blender -b --factory-startup -P render.py -- shots coffee mood:idle mood:tired mood:think mood:type mood:read mood:team mood:wait mood:done mood:oops mood:sleep
blender -b --factory-startup -P saucer.py -- shots look           preview each movement in the saucer
blender -b --factory-startup -P saucer.py -- shots set            the empty room, and where the live parts go
blender -b --factory-startup -P saucer.py -- shots busy wait calm nap cheer
(same for kitchen.py and office.py)
npm install
node pack.cjs shots ../hooks/film
blender -b --factory-startup -P saucer.py -- . save               save as saucer.blend, which you can open in Blender to see the model
```

On a Mac, replace `blender` with `/Applications/Blender.app/Contents/MacOS/Blender`. Rendering uses the graphics card automatically (Metal on a Mac, OPTIX or CUDA elsewhere).

Inspiration (ideas only, none of their code or images are used): [clawd-on-desk](https://github.com/rullerzhou-afk/clawd-on-desk), [crosspet](https://github.com/lokicorvus/crosspet).

Design rules (follow these when changing the character):

- **One piece of glowing coral porcelain**: pale pink-white at the top of the head, fading down to orange-red. Head, body, hands and feet are a single form with no seams, mold lines or thin lines of any kind, and the overall shape is round.
- **Only two glowing white eyes on the face**: no frame around them, no mouth, and nothing on top of the head. Expressions and activity are shown entirely with the eyes (upright, spinning, smiling, > <, closed).
- **Both sizes are the same character**: the 3D version and the small avatar in `hooks/badge.ts` must match, so a change to one means changing the other. They share the same colors: pale pink-white at the top of the head and peach at the chin. In the small avatar, a ring of coral behind the white eyes keeps the contrast.
- **Places are simple and clean**: large shapes, light colors, round corners, a few big objects that still read at panel width. Coral is for the character and one or two accents.
- **The background never moves**: the view, walls and lights don't sway or flicker, so it doesn't make anyone dizzy. Only Tappy and what it is using move.
- **Design for the setting; screens are optional**: the saucer shows its state with a light strip and a button, the kitchen with its flame and timer. Where there are screens, they show symbols, never words.
- **“Your turn” is always obvious**: Tappy stops, waves, and a red exclamation mark appears next to it.
- **Easy on the battery**: if anything in an image moves, the whole image is redrawn. So everything that moves is in the front image and changes step by step with the frames (`onBeat`, `breathe`), never continuously. A test checks this.
- **Physically plausible**:
  - Everything Tappy uses faces it and is within reach, about 1.2 away.
  - Tappy can only use the panel its body is facing. It turns first, then its hands come down. Before turning, it winds up in the opposite direction, then turns slightly too far and settles back, with the hands half a beat behind.
  - Movement is always continuous. You must be able to see the hands travel from one thing to the next. They can't jump from one place to another. Most clips run at 15 to 25 frames per second.
  - Hands really touch the keys and really hold the throttle, the wok, the knife and the spoon. Every part has a base or a bracket. Nothing floats in midair.
  - Lights match what Tappy does: which key is hit in which frame is in `LEFT` and `RIGHT` in `saucer.py` and `HITS` in `saucer.ts`, so a change to one means changing the other.
