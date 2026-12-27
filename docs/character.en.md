[繁體中文](character.md)

# How Tappy was made

![Tappy turning back and forth in a flying saucer, working the controls](images/busy.webp)

Modeled and rendered in [Blender](https://www.blender.org/) 5.3. Everything is in `art/`:

- `model.py`: the character (head, body, hands and feet merged into one continuous surface, reshaped for every frame), the iced coffee, and the small desk used in the solo clips.
- `office.py`: the other place you can pick, an office with a curved white desk.
- `saucer/`: the cockpit on Home. `kit.py` holds what every part shares: coordinates, the console surface, materials (brushed titanium, leather, glass) and basic parts. `hull.py` is the dome and hull, `console.py` the console body, `front.py` the instruments in front and on the right, `side.py` the throttle and the displays on both wings, `space.py` the planet outside, `light.py` the lights and camera, and `film.py` puts it together and moves the character. `peek.py` previews single parts. Always run it through `blend.sh`, which queues jobs so too many Blenders don't run at once.
- `render.py`: the solo clips for each state, rendered frame by frame in Cycles as PNGs with a transparent background.
- The picture on Home, back to front: space and screen contents (drawn live by `hooks/space.ts` and `hooks/saucer.ts`, which is why they move), the cockpit (the dome and screens are transparent holes), and the cut-out character. The last two are separate images stacked on each other, because each has its own size limit, which leaves room for high resolution. The shadow Tappy casts on the console is the difference between two renders, one with Tappy and one without. The coral glow on the metal is part of the cockpit render.
- To add another place, draw it in two layers as `hooks/stage.ts` does (`pane` puts content on the screens at the back, `actor` plays Tappy in front), then add an entry to `hooks/places.ts` and to `Place` in `types`. It then shows up in Settings.
- The 40-pixel avatar isn't made here. All of it is drawn as vectors in `hooks/badge.ts`. When changing the avatar, look at it at 100% zoom and actual size, because a 2x preview is misleading.
- `pack.cjs`: compresses the PNGs to AVIF and writes them to `hooks/film/` (generated files, don't edit them by hand). The body doesn't move while Tappy works a panel, so whatever is the same in every frame is worked out and stored only once, and each frame stores just the hands and the throttle. `HOLDS` must match `FRONT`, `LEFT` and `RIGHT` in `film.py`, minus the last frame of each, where the head has already started to turn.

At run time the mod only plays the finished images. It doesn't run any 3D. To render everything again (about half an hour on an RTX 4060 with two Blender instances running at once):

```
blender -b --factory-startup -P render.py -- shots look           preview one frame of each state
blender -b --factory-startup -P render.py -- shots coffee mood:idle mood:tired mood:think mood:type mood:read mood:team mood:wait mood:done mood:oops mood:sleep
blender -b --factory-startup -P saucer/film.py -- shots look      preview each movement in the saucer
blender -b --factory-startup -P saucer/film.py -- shots set
blender -b --factory-startup -P saucer/film.py -- shots busy wait calm nap cheer
blender -b --factory-startup -P saucer/space.py -- shots          the planet and moon outside
blender -b --factory-startup -P office.py -- shots set            the office
blender -b --factory-startup -P office.py -- shots busy wait calm nap cheer
npm install
node pack.cjs shots ../hooks/film
blender -b --factory-startup -P saucer/film.py -- . save          save as tappy-tokens.blend, which you can open in Blender to see the model
```

On a Mac, replace `blender` with `/Applications/Blender.app/Contents/MacOS/Blender`. Rendering uses the graphics card automatically (Metal on a Mac, OPTIX or CUDA elsewhere).

Inspiration (ideas only, none of their code or images are used): [clawd-on-desk](https://github.com/rullerzhou-afk/clawd-on-desk), [crosspet](https://github.com/lokicorvus/crosspet).

Design rules (follow these when changing the character):

- **One piece of glowing coral porcelain**: pale pink-white at the top of the head, fading down to orange-red. Head, body, hands and feet are a single form with no seams, mold lines or thin lines of any kind, and the overall shape is round.
- **Only two glowing white eyes on the face**: no frame around them, no mouth, and nothing on top of the head. Expressions and activity are shown entirely with the eyes (upright, spinning, smiling, > <, closed).
- **Both sizes are the same character**: the 3D version and the small avatar in `hooks/badge.ts` must match, so a change to one means changing the other. They share the same colors: pale pink-white at the top of the head and peach at the chin. In the small avatar, a ring of coral behind the white eyes keeps the contrast.
- **Everything in the saucer has a purpose**: warm titanium, dark panels and leather, lit only by amber, warm white and a little mint. Red is only for the two guarded switches and the “Your turn” alert, and coral belongs to the character alone, so it stands out. No neon-green hacker look.
- **Screens and the view outside are holes**: their content sits behind the cockpit image, so the parts in front cover it naturally. Don't draw it on top, or it spills over other things.
- **Physically plausible**:
  - Everything Tappy uses faces it and is within reach (keys at a radius of about 1.13, the throttle about 1.3 at full push). `kit.mount` places things by angle on the console's surface, so screens always point at Tappy.
  - Tappy can only use the panel its body is facing. It turns first, then its hands come down. Before turning, it winds up in the opposite direction, then turns slightly too far and settles back, with the hands half a beat behind.
  - Movement is always continuous. You must be able to see the hands travel from the keys to the ignition button, and from the throttle into a turn. They can't jump from one place to another. Most clips run at 15 to 25 frames per second.
  - Hands really touch the keys (`kit.TOUCH`) and really hold the throttle bar (`gripping` in `film.py`). Every part has a base, a bracket or a screw. Nothing floats in midair.
  - The saucer responds to what Tappy does: stars stretch into lines only when it pushes the throttle or presses ignition, and the ship banks toward the side it is working on. The timetables are `YAW`, `PUSH` and `IGNITE` in `film.py` and `TURNS` in `saucer.ts` (banking, speed and key flashes are all worked out from it), so a change to one means changing the other.
