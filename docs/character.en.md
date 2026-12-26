[繁體中文](character.md)

# How Tappy was made

![Tappy turning back and forth at its curved workstation, typing](images/busy.gif)

Modeled and rendered in [Blender](https://www.blender.org/) 5.3. Everything is in `art/`:

- `model.py`: the character (head, body, hands and feet merged into one continuous surface, reshaped for every frame), the desk and devices, and the iced coffee.
- `render.py`: the movements for each state, rendered frame by frame in Cycles as PNGs with a transparent background. The workstation on Home has three layers: the desk with nobody at it (`set`), the screen contents (drawn live by `hooks/scenery.ts`, which is why they move), and the cut-out character. The shadow Tappy casts on the desk is the difference between two renders, one with Tappy and one without. The 40-pixel avatar isn't made here. All of it is drawn as vectors in `hooks/badge.ts`. When changing the avatar, look at it at 100% zoom and actual size, because a 2x preview is misleading.
- `pack.cjs`: compresses the PNGs into AVIF strips and writes them to `hooks/film/` (generated files, don't edit them by hand). The body doesn't move while typing, so it is stored only once (`desk:body`) and each frame stores just the hands. `HOLDS` must match `is_steady` in `render.py`.

At run time the mod only plays the finished images. It doesn't run any 3D. To render everything again (about half an hour on an RTX 4060 with two Blender instances running at once):

```
blender -b --factory-startup -P render.py -- shots look:mood     preview one frame of each state (use look:desk for the workstation)
blender -b --factory-startup -P render.py -- shots set coffee desk:busy desk:body desk:wait desk:calm desk:nap desk:cheer
blender -b --factory-startup -P render.py -- shots mood:idle mood:tired mood:think mood:type mood:read mood:team mood:wait mood:done mood:oops mood:sleep
npm install
node pack.cjs shots ../hooks/film
blender -b --factory-startup -P render.py -- . save              save as tappy-tokens.blend, which you can open in Blender to see the model
```

On a Mac, replace `blender` with `/Applications/Blender.app/Contents/MacOS/Blender`. Rendering uses the graphics card automatically (Metal on a Mac, OPTIX or CUDA elsewhere).

Inspiration (ideas only, none of their code or images are used): [clawd-on-desk](https://github.com/rullerzhou-afk/clawd-on-desk), [crosspet](https://github.com/lokicorvus/crosspet).

Design rules (follow these when changing the character):

- **One piece of glowing coral porcelain**: pale pink-white at the top of the head, fading down to orange-red. Head, body, hands and feet are a single form with no seams, mold lines or thin lines of any kind, and the overall shape is round.
- **Only two glowing white eyes on the face**: no frame around them, no mouth, and nothing on top of the head. Expressions and activity are shown entirely with the eyes (upright, spinning, smiling, > <, closed).
- **Both sizes are the same character**: the 3D version and the small avatar in `hooks/badge.ts` must match, so a change to one means changing the other. They share the same colors: pale pink-white at the top of the head and peach at the chin. In the small avatar, a ring of coral behind the white eyes keeps the contrast.
- **Devices stay in the background**: the desk is white and the devices are dark gray and silver. Only a few keys and one laptop are coral, so the character stands out.
- **Physically plausible**:
  - Every device Tappy uses faces it directly. `Desk` places things by angle, so screens always point to the center of the circle. If the camera can't see the front of a screen (the two laptops), you see only its back. Don't turn it around to make it look better.
  - Tappy can only type on the device its body is facing. It turns first, then its hands come down. Before turning, it winds up in the opposite direction, then turns slightly too far and settles back, with the hands half a beat behind.
  - Movement is always continuous. You must be able to see the hands travel from the keyboard to the phone, and from typing into a turn. They can't jump from one place to another. Most clips run at 15 to 25 frames per second.
  - Hands really touch the keys (`Desk.TOUCH`), feet stand on the floor, and the large displays stand on their own stands. Nothing floats in midair.
  - Changes on the screens have to match what Tappy is doing. The timetables are `YAW` in `render.py` and `TURNS` in `scenery.ts`, so a change to one means changing the other.
