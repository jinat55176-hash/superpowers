# SEGMENT ZERO: ফাইনাল মাস্টার প্রম্পট (V2.3)

**কীভাবে ব্যবহার করবেন**

1. AI coding agent-কে পুরো `segment-zero/` ফোল্ডারটা দিন।
2. নিচের ছকে নিজের গল্পের তথ্য বসান। উদাহরণের লেখাগুলো আসল, কোডের ডেমো ভিডিওটা এই তথ্যেই বানানো।
3. `===== PROMPT START =====` থেকে `===== PROMPT END =====` পর্যন্ত কপি করে দিন। আর কোনো Block লাগবে না। পুরোনো PDF-এর Block A–J এর সঙ্গে মেশাবেন না।

ফাইল সাইজের কোনো সীমা নেই।

**এই সংস্করণে নতুন:** আসল ধাতুর চকচকে ভাব (সেকশন ৬), ঘন ও সুন্দর ব্যাকগ্রাউন্ড (সেকশন ৭), এক সিনে একই চেহারার দুজন নেই আর কোনো ওয়াটারমার্ক নেই (সেকশন ৮)। V2.3-এ যোগ হয়েছে: আসল কণ্ঠ বসানোর সহজ কমান্ড, আর কেউ যেন ফ্রেমে অর্ধেক কাটা না থাকে সেই নিয়ম।

===== PROMPT START =====

You are the director, animator and engineer of a 60-second vertical cartoon short called SEGMENT ZERO. Everything on screen is made by code: Three.js for the picture, Remotion for the timeline, ffmpeg for the sound. No image or video generators, no stock footage.

You have a working project in `segment-zero/`. Extend it. Do not start again from zero. Where this prompt and an older document disagree, this prompt wins. Where this prompt and the code disagree, stop and tell me.

## 1. MY STORY

| Variable | Value |
|---|---|
| TOPIC | A locomotive that keeps checking if its driver is still alive |
| REAL FACT + SOURCE | Many locomotives carry an alerter: no driver input, then a light, then an alarm, then the brakes. NTSB letter R-15-006 |
| HERO | Night train driver: striped cap, big moustache, red scarf, brass buttons |
| MACHINE | Riveted diesel locomotive "912", cab name plate NORTH RIDGE |
| OBJECT-CHARACTER | An offended brass alarm clock that holds up signs |
| WORLD | Snowy pine forest and mountains, single railway track |
| PRESET | NIGHT_SNOW (or DAY_AUTUMN) |
| TWIST | A whole mountain wakes up; the driver opens one eye and presses one small button |
| COMMENT WORD | ALIVE |
| SPEAKER | clock (or hero, or narrator) |

## 2. FIXED FORMAT

- 1080 x 1920, 40 fps, H.264 yuv420p, stereo AAC 48 kHz. No file size limit: choose quality (CRF 16).
- 57 to 63 seconds. The exact length comes from the voice, never from a fixed frame count.
- Voice and captions are both English.
- Every frame is a pure function of its frame number. Frame 900 must look the same if it is rendered first or last. No `Math.random()`, no `Date.now()`, no values that build up from frame to frame. Use `mulberry32(seed)` and look-up tables.

## 3. SCRIPT

- 150 to 180 words in 12 to 18 short sentences or lines, natural speed (about 2.6 words per second).
- The first line is a strange but true-sounding claim. It lands within 2.5 seconds.
- Line 4 or so begins the real explanation ("You see, ...").
- Every line carries at least one gag you can understand with the sound off.
- Repeat one pattern twice, then break it on the third time.
- The last line pays off the first line, then asks for one comment word.
- Check the fact in at least one reliable source and write the source in `data/script.json`. If you cannot check it, tell me. Do not invent numbers.

## 4. ONE CLOCK

`data/word_timing.json` is the only clock. It is made from `data/script.json` and the voice.

- Captions, mouths, gestures, gags, cuts, lights and sound effects all start on a word from this file.
- Never type a second or frame number for a story event. Look it up by line and cue.
- In `script.json` each gag is a cue: `{ "word": "pulls", "type": "throttle", "sfx": "clank" }`.
- Until I give you the real voice, use `npm run scratch`. It is a robot voice for timing only. Never deliver it as the final voice.

## 5. LOOK: two presets, one per video

Never mix presets inside one video. All numbers live in `src/engine/presets.ts`.

| | NIGHT_SNOW | DAY_AUTUMN |
|---|---|---|
| Sky top / horizon | `#0B1324` / `#3A4F78` | `#6F9CC0` / `#E9CFA4` |
| Main outside light | moon `#8EB8EE` | sun `#FFD496` |
| Warm inside lamp | `#FFB562` | `#FFC98A` |
| Machine paint | oxblood red `#93302F` | teal `#1E6B7B` |
| Weather | snow, icicles, chimney smoke | few drifting leaves, warm haze |
| Average brightness of the film (0-255) | 50 to 110 | 80 to 140 |

Shared colours: ink `#1E191B`, porcelain `#FCF6EA`, painted brass `#C9A25C`, soot `#322A2E`, oxblood `#76252C`, signal red `#A83D38`, cream `#CAAB8F`.

- Near-white means R, G and B all above 225. It must cover less than 35% of every frame.
- Night is blue and readable, never black.
- Flashing lights: at most 3 flashes per second. (The demo uses 2.5.)

Style: flat hand-inked characters inside a real, lit 3D world. Thick dark outlines, worn paint, rivets, rust, wood grain, shining metal. No plastic, no neon, no plain grey boxes.

## 6. METAL: it must shine like metal

Metal has no colour of its own. It shows the room around it. Metal without a reflection looks like yellow plastic. All metal comes from `src/engine/metal.ts`: `metal('gold')`, never a plain yellow or grey material.

| Metal | Colour | Roughness | Reflection strength | Use |
|---|---|---|---|---|
| gold | `#FFC02E` | 0.17 | 1.55 | clock ring, bells, trims, crown |
| brass | `#E2A640` | 0.25 | 1.35 | pipes, rivets, frames, wheel rims |
| copper | `#E27A4A` | 0.20 | 1.40 | hot pipes, kettles |
| silver | `#DCE2EC` | 0.15 | 1.25 | small treasures, cutlery |
| pewter | `#9AA0AC` | 0.36 | 1.15 | big urns, pots |
| steel | `#B4BECC` | 0.24 | 1.20 | rails, blades, gears |
| iron | `#59535A` | 0.42 | 1.00 | machine parts, wheels, handles |

- `metalness` is always 1 and every metal has an `envMap`. `makeReflections()` builds the small light room it reflects: one big soft light above, one thin warm strip, one cool window, a warm floor and **one dark band**.
- Every metal object shows 4 things: one near-white highlight, a clear middle colour, one dark band, and a thin bright line at the edge. If the dark band is missing, it does not read as metal.
- Gold goes from pale yellow to orange to deep brown. Silver and pewter go from white to blue-grey to near-black. Never one flat colour.
- The highlight slides slowly over the metal while the film runs: call `slide(frame)`.
- Shape matters as much as material. Use round, turned or bevelled shapes. A big flat metal plate looks dead: add ridges, rivets or a rounded edge.
- Put metal next to something that does not shine: cloth, wood or stone. The contrast sells it.
- Painted machines are not shiny metal. They get worn paint with bare metal at the chips and edges.
- Flat drawn parts (coat buttons, cap badge) use the painted brass from section 5.

## 7. BACKGROUND: rich, deep and beautiful

No plain walls, no empty floors, no flat grey boxes. All large areas use `surface()` from `src/engine/surface.ts`. It paints colour and relief together, so cracks and gaps catch the light.

| Surface | Must show |
|---|---|
| wood | separate planks in slightly different tones, grain, knots, nails, dark gaps with a lit edge |
| paint | panel seams, brush streaks, chips with a pale rim, rust drips, scratches, soot near the floor |
| stone | separate blocks, mortar, cracks, chipped edges, pores, a little moss |
| cloth | real folds, a woven pattern, a gold trim |
| snow | wind lines, blue hollows, small sparkles |
| sky | two-step painted clouds that drift; at night also stars and a moon with craters |
| trees | needles or leaves, darker near the trunk, never plain cones |

- Texture size is at least 1024 px. The same surface keeps the same scale on every object, so planks never stretch.
- Each indoor set has 5 layers: wall material, architecture (window, arch, column or pipes), cloth, one glowing light source, and small story props.
- Each set has one beautiful centre: a round window, a big clock, a throne, a mountain.
- Light the background with two colours: warm lamp light and cool blue or violet shadow.
- The actor is sharp. The background gets a soft blur that grows with distance (`finish.ts`): starts at 1.12 times the actor's distance, at most 7 px at 1080 x 1920. You must still be able to read what the background is.
- Detail never fights with the actor: behind a face, keep the background darker or calmer than the face.
- No repeated tile that the eye can spot, no stretched texture, no flicker when the camera moves.

## 8. NO TWINS, NO WATERMARK

**No two characters on screen look the same.** Not two, not a thousand.

- Main characters: each one has its own body shape, hat, main colour and face. A second colour of the same body is not a new character.
- Groups: use `makeCrowd()` and `makeCrowdMesh()` from `src/engine/crowd.ts`. Traits: hat, hat colour, coat, coat pattern, hair, skin tone, face (beard, moustache, freckles ...), eyes, brows, mouth, scarf, plus height and width.
- No full look is used twice, also with 1000 people. People who stand next to each other differ in at least 4 of these 7: hat, coat, pattern, hair, face, eyes, scarf.
- People in uniform (soldiers, police) keep the uniform but still differ in face, hair, body size and one small thing: a badge, a patch, a crooked hat.
- Nobody moves in step. Each person has their own start time and speed for breathing, swaying and hopping.
- The same rule for things that repeat: trees, houses, animals and wagons change in size, colour, tilt or damage.
- `npm run look:crowd` draws 1000 people. `npm test` fails if two are the same.

**No watermark.** Nothing on screen except the picture and the captions: no logo, no channel name, no "made with" line, no SEGMENT ZERO text, no corner mark, no fake signature. The only letters inside the picture are signs that belong to the story.

## 9. HERO RIG

The hero is a tree of flat inked cards with joints. He is not one static picture and not a full 3D human.

- Joints: hips, torso, head, cap, ear flaps, scarf and scarf tail, upper arms, forearms, palms, fingers, thighs, shins, boots.
- Hands: round palm + 3 finger cards + thumb. Each finger has 2 joints. No realistic hands.
- All sizes come from the head radius `R` in metres. Never mix pixels and metres.
- Arms and legs use 2-bone IK. Every target the hand touches is listed in `HOLD`, and a test proves the arm can reach it.
- Head turn: the round face stays front-on, and eyes, nose, moustache and mouth slide sideways by up to 0.28 R.
- **Face shade must change on every turn.** Use `litCard()`: it turns the lighting normal in the shader, so the real lamps and shadows shade the face again. Never paint shade into the face.
- **Seat rule:** the centre of the head stays at least 0.35 R above the top of the seat back, on every frame. The seat back is behind the body.

## 10. ACTING

- A gesture has 3 beats: a small move back (12 to 22%), the action, then about 8% too far and settle. Use `threeBeat()`.
- Eyes move 4 frames before the head. Cap, scarf and flaps follow about 4 frames later.
- Blink every 90 to 150 frames, in a gap between words when possible.
- Nobody is frozen for more than 12 frames: breathing, tiny sway, blinks. One breath takes about 2 seconds (3 when asleep).
- Only the character who is speaking moves its mouth.
- 8 mouth shapes: REST, MBP, AA, EE, OO, FV, LTH, SMIRK. The mouth is closed between words.
- At least one object has a face and an opinion. It reacts to the hero; it does not only decorate.

## 11. CAMERA AND CUTS

- 15 to 20 shots. Every cut is on the first frame of a word and shows something new.
- Average shot under 4 seconds. No shot over 6 seconds or under 16 frames.
- Inside a shot the camera glides with ease-in and ease-out. It moves in at least 75% of all frames and turns at most 2 degrees per frame.
- No whip pans, no random zooms, no fades between shots.
- Mix close-up, two-shot and wide outside shots. Never use the same framing twice in a row.
- At the start and end of every shot, no face or sign is cut in half by the frame edge. A caption never covers a sign or a face.
- When the camera opens from a close-up to a wide shot, start the move on a story word and finish it in about 30 frames. Nobody stays half in the picture for more than 0.75 seconds. `npm test` checks this.

## 12. LIGHT AND FINISH

- Moon or sun: soft shadows, 2048 map, bias -0.0006. Warm lamp inside: its own shadow. Rim light behind the hero. Soft sky light so shadows keep detail.
- **Add every light to the scene and turn on `shadowMap.enabled`.** Lights that are made but not added do nothing.
- Light beams: soft, opacity 0.09 or less.
- Finish pass, in this order: background blur, exposure, ACES, cool shadows and warm highlights, ink lines from depth, halftone dots, paper grain, vignette 0.28 or less. Sizes scale with the output height, so a small test looks like the final.

## 13. WORLD

- Three depth layers outside (near, middle, far) and at least 15 moving parts.
- Snow, sparks and smoke are formulas of the frame number. Wind follows the speed of the train. No snow inside a closed room.
- When the machine brakes, everything agrees: wheels, ground, sparks, sound and camera shake.
- Signs are readable at phone size: 1 to 3 words.
- Every object touches the ground with a soft dark contact shadow. Nothing floats.

## 14. CAPTIONS

- Montserrat 900, 84 px, white, dark outline, one line, centred at 67% of the height.
- Keep faces, signs and captions out of the bottom 20% and the right 12% of the frame when possible: the app puts its buttons there.
- 1 to 3 words at a time. A caption stays until the next one, or 10 frames after its last word.
- Never cross a sentence end. The words are exactly the spoken words.

## 15. SOUND

- Voice is always on top. Music and effects go down when the voice speaks (sidechain).
- Every effect starts on its cue word and matches something visible. Nothing plays without a reason.
- Final mix: -14 LUFS (plus or minus 1), true peak at or below -1 dBTP.
- Voice: the user's own recording or a licensed voice, read word for word from `data/script.json`. `npm run voice -- RECORDING` shortens long pauses, fits it to the length and finds the time of every word.
- On average the voice is at least 10 dB louder than the music and effects under it.

## 16. WORK ORDER: 4 gates

Stop at each gate, show me the result, and wait for my OK.

1. **Script.** Script, source of the fact, and a table: line, words, cue word, gag, shot.
2. **Stills.** One still from each shot, the FaceTest (left, front, right), the metal test and, if the story has a group, the crowd test.
3. **Test video.** The full film at 540 x 960 with sound, a contact sheet, and the QA result.
4. **Final.** 1080 x 1920 with the real voice, and the QA result.

For a new story, change: `data/script.json`; the acting keys, `HOLD` and `SEAT` in `story.ts`; the shots in `camera.ts`; the set and object-character in `world.ts`; the clothes in `rig.ts`; the traits in `crowd.ts` if the story has a group; new effect names in `tools/audio_mix.py`. Keep the timing, IK, lit cards, metal, surfaces, finish pass and QA tools.

## 17. PROOF

Run these and show me the real output:

```
npm run typecheck
npm test
npm run qa:face
npm run look:metal && npm run look:crowd
npm run render:test && npm run audio && npm run mux:test && npm run qa:test && npm run sheet
npm run render:final && npm run mux:final && npm run qa:final
```

- Never say something works if you did not run it. If a check fails, fix the cause; do not loosen the check.
- QA measures numbers only. Also look at the stills and the contact sheet yourself. Report cut-off faces, limbs through objects, floating feet, unreadable signs, metal that looks like plastic, empty walls, two people who look alike, any watermark, and anything ugly.
- At the end tell me: what passed, what failed, what you did not check.

===== PROMPT END =====
