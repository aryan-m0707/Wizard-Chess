# ElevenLabs attack prompts

Paste one text block at a time into Sound Effects. Set the displayed clip duration separately. The web prompt limit is 450 characters. The API accepts requested lengths from 0.5 to 30 s, so request at least 0.5 s, then trim one-shots in the editor. Use a single cycle from the generated current bed for Bishop. Seconds in the complete prompts indicate the edit at normal speed. As practical deliverables use 48 kHz PCM WAV masters. Seek a clean direct onset, audition variants, and place sample landmarks in the editor at the documented times. Keep the playback masters source-centered for positional mixing. [ElevenLabs Sound Effects](https://elevenlabs.io/docs/help-center/product/core-capabilities/sound-effects/what-is-sound-effects) · [Duration and loop settings](https://elevenlabs.io/docs/api-reference/text-to-sound-effects/convert)

**Complete takes are alternatives to layered playback.** Render one 1× version at Showcase distance. Do not stack a complete take with its corresponding layers. A generated waveform is a sketch until its transient positions have been verified. Turn a static take into a release/impact split if it needs to track distance. Preserve the attack edges when adjusting sections.

## A · Complete takes

### King · Sovereign’s Wrath

Set **1.800 s** as the target. Edit to 1800.000 animation ms. Suggested review filename is `k_showcase_complete.wav`.

```text
1.800 s dark fantasy game effect. 0.080–0.640 rising deep crown resonance, restrained golden overtones. 0.680 greatsword gathers air, 0.780 commanding crescent release, 0.960 one thick stone-metal impact with short bright edge. 1.035 low floor pulse, 1.140 chipped stone, then falling royal overtones that fade by 1.800. Dry centered source. No music, speech, ambient sounds or long room tail.
```

### Queen · Celestial Cataclysm

Set **2.193 s** as the target. Edit to 2192.788 animation ms. Suggested review filename is `q_showcase_complete.wav`.

```text
2.193 s celestial wand spell. 0.060 crystalline focus rises; 0.460 airy orbiting chords form above the target and crest at 0.720. 0.740 poised wand gesture, 0.900 layered light spirals downward. 1.090 deep arcane detonation with glass transient. 1.185 broad low wave, 1.330 tiny crystal fragments, shimmer thinning to silence by 2.193. No music, speech, ambience or horror tones.
```

### Bishop · Arcane Stormbolt

Set **1.964 s** as the target. Edit to 1964.246 animation ms. Suggested review filename is `b_showcase_complete.wav`.

```text
1.964 s precise magical lightning shot. 0.080 fine wand static builds toward 0.550, tightens on a 0.560 aim. At 0.740 a dry electric snap sends a fast narrow sizzling streak. At 0.901 a distinct target crack with compact bass, branching sputter, 0.976 shallow ground pulse, 1.141 tiny energized fragments. Downward-decaying static fades to silence by 1.964. No music, speech, thunder roll or ambience.
```

### Knight · Skyfall

Set **1.280 s** as the target. Edit to 1280.000 animation ms. Suggested review filename is `n_showcase_complete.wav`.

```text
1.280 s enchanted stone knight leap, close and dry. At 0.040 a small rising stone brace, at 0.250 quick lift and restrained dust scuff. From 0.470 an agile magical weapon sweep accelerates downward. At 0.740 one compact mount-and-weapon landing with dense bass and a sharp stone tick. At 0.920 small fragments, then a short falling decay. No music, speech, neighing, hoof gallop or ambience.
```

### Rook · Fault Line

Set **1.650 s** as the target. Edit to 1650.000 animation ms. Suggested review filename is `r_showcase_complete.wav`.

```text
1.650 s massive enchanted stone shield strike, close dry source. 0–0.360 deep structural brace. From 0.330 brief weighted travel; at 0.600 gather a growing floor fracture, 0.630 forceful shield drive. At 0.840 one crushing low hit with simultaneous ground pulse and a sharp stone snap. At 1.020 falling angular fragments. Heavy low resonance drops away by 1.650. No music, speech, explosions or ambience.
```

### Pawn · Crosscut

Set **1.310 s** as the target. Edit to 1310.000 animation ms. Suggested review filename is `p_showcase_complete.wav`.

```text
1.310 s dry dual-sword stone-statue capture. 0.120 short paired steel draws. 0.350 right blade swish, 0.480 light metallic tick with sparks. 0.510 left blade crossings accelerate; 0.650 heavier metal-on-stone finishing bite with low-mid weight. 0.830 short chipped-stone scatter. 0.960 compact sheath seat, gone before 1.310. Preserve two clear attack accents. No music, speech, gore or ambience.
```

## B · Synchronized layers

Trigger times are animation ms. `I` is main impact. `defeat` and `shockwave` use live markers. Percentages are relative mix strength, adjusted by ear. A transient with an immediate attack gets its first peak on the landmark. Use a 1–3 ms microfade only if the file clicks. For sounds where the trigger and peak differ, trim, slip or time-fit the pre-peak portion in the editor, keeping the convincing transient. Fade figures apply around the source clip boundary or runtime gate and are independent of generation duration. [Exact events and curves](COMBAT_AUDIO_TIMELINES.md)

### King · Sovereign’s Wrath

Layers give independent crown, sword and rock controls. The complete take is practical as a single normal-speed Showcase alternative.

#### `royal_crown.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.75 s | 80 → 640 ms | 64% | rising harmonic density over steady bass | 30 / 5 ms | Crown orb | One shot | Both factions |

```text
Low register bowed bronze resonance from an enchanted crown, steady fundamental with slowly rising gold harmonics and fine metallic grit. Let it swell in a single breath and leave a short quiet tail. No music, speech or ambience.
```

#### `royal_crescent.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | 680 → 780 ms | 83% | rising air then falling low-mid sweep | 8 / 12 ms | Sword tip → target | One shot | Both factions |

```text
One heavy royal greatsword sweep for a stone king. Start with slow steel air, then a broad decisive low-mid magical crescent with a thin gold edge. No collision in this clip. No music, speech or ambience.
```

#### `royal_strike.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.65 s | 960 → 960 ms | 100% | transient upper mids + 65–110 Hz body | 0 / 18 ms | Target | One shot | Both factions |

```text
One heavy sword-on-stone impact with a crisp steel edge, a deep clean body and a controlled bronze ring. Transient at the start, then a short decaying tone. No separate stones or distant echo. No music, speech or ambience.
```

### Queen · Celestial Cataclysm

Layers maintain a readable wand → seal → pillar → victim path and accommodate the distance-dependent settling tail. Use a complete cue only with the specified lane and pace.

#### `celestial_wand.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.74 s | 60 → 460 ms | 52% | rising upper mids / glass glints | 12 / 18 ms | Wand | One shot | Both factions |

```text
A slender crystal wand activates in soft glass harmonics and a short gathering swirl. Rise gracefully from a tiny chime to layered upper mids, then thin out. Keep it close and gentle. No music, speech or ambience.
```

#### `celestial_seal.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.65 s | 460 → 720 ms | 60% | sustained midrange, slowly brighter | 25 / 25 ms | Above target | One shot | Both factions |

```text
Interlocking bands of glass and bowed metal rotating overhead. Slow layered harmonic change with airy blue glints and warm golden undertones. Smooth handoff from soft opening to a poised crest. No music, speech or ambience.
```

#### `celestial_descent.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | 900 → 1070 ms | 86% | falling register with rising loudness | 5 / 8 ms | Above target → victim | One shot | Both factions |

```text
One swift downward sweep of three braided magical tones, airy glass above a dense violet-like harmonic body. Fall in pitch while gaining weight and loudness. End cleanly before any collision. No music, speech or ambience.
```

#### `celestial_burst.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.68 s | 1090 → 1090 ms | 100% | sub/bass bed + sharp glass attack | 0 / 25 ms | Target | One shot | Both factions |

```text
One concentrated celestial strike, deep clean bass and a crisp crystalline snap at the start. Bloom into several high glass flecks and a warm harmonic decay. Keep the tail controlled and avoid a second explosion. No music, speech or ambience.
```

### Bishop · Arcane Stormbolt

Use layers. Time-fit controlled electricity to the lane while keeping the release and target transient as separately aligned events.

#### `stormbolt_charge.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.80 s | 80 → 550 ms | 61% | rising upper-mid crackle with firm mid bed | 12 / 10 ms | Crook orb | One shot | Both factions |

```text
Close static building at one crook tip. Tiny irregular crackles cluster and get denser and brighter over a compact midrange charge. Form a steady precise focus and cut away quickly. No music, speech or ambience.
```

#### `stormbolt_release.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | 740 → 740 ms | 86% | fast clipped treble and upper mids | 0 / 8 ms | Crook orb | One shot | Both factions |

```text
One sharp directional electric snap from a magical wand. Immediate narrow transient, compact midrange bite and a very short sizzle. No thunder, ground strike or fragments. No music, speech or ambience.
```

#### `stormbolt_travel.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | 740 → I−10 ms | 68% | sustained bright mids, gently sweeps upward | 4 / 8 ms | Crook → target | Optional seamless bed, cut short in play | Both factions |

```text
A narrow stream of crackling electricity with continuous irregular fine grain and stable level. Keep the line thin, seamless, directional and dry, with no separate launch or landing hit. No music, speech or ambience.
```

#### `stormbolt_hit.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.55 s | I → I ms | 97% | upper-mid crack + compact 85–145 Hz weight | 0 / 15 ms | Target | One shot | Both factions |

```text
One hard electrical crack with a small fast bass body right at the start, then close branching fizz with progressively smaller snaps and falling residual static. No thunder roll or environment. No music, speech or ambience.
```

### Knight · Skyfall

A complete cue is viable at 1× because every legal capture is the same distance. Use layers if capture speed can change or for precise independent positioning.

#### `skyfall_lift.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.65 s | 40 → 270 ms | 58% | rising low mids → airy highs | 10 / 14 ms | Attacker → moving mount | One shot | Both factions |

```text
A carved stone mount braces, rises quickly, and kicks up one tight dry grit puff at takeoff. Move from short ceramic friction into nimble rising air, clear of a gallop or horse vocal. No music, speech or ambience.
```

#### `skyfall_drive.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | 470 → 715 ms | 78% | falling pitch, sharpening upper mids | 6 / 12 ms | Moving weapon | One shot | Both factions |

```text
Fast agile stone knight weapon sweep in a downstroke. A dry blade-air transient grows sharper as it descends, with only a tiny trace of magical harmonics. Leave the landing free. No music, speech or ambience.
```

#### `skyfall_landing.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.55 s | 740 → 740 ms | 95% | transient grit + dense bass | 0 / 20 ms | Target | One shot | Both factions |

```text
One compact stone mount and weapon landing as a single hit. Lead with a sharp mineral tick over solid bass weight and tuck a short dusty scuff underneath. Tight ground reaction, then a clean decay. No music, speech or ambience.
```

### Rook · Fault Line

Use layers. Attach step ticks to motion, keep the drive tied to the release window and schedule impact and debris off I.

#### `fault_load.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.60 s | 0 → 360 ms | 64% | sustained low mids with tightening grit | 16 / 24 ms | Attacker | One shot | Both factions |

```text
Weight shifts within a massive moving stone statue. Muffled masonry creak thickens to a brief stressed grind and recedes. Single grounded brace, minimal upper treble. No music, speech or ambience.
```

#### `fault_drive.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | I−240 → I−40 ms | 79% | falling bass/mids + increasing crack texture | 8 / 13 ms | Advancing shield | One shot | Both factions |

```text
A short heavy shield shove preceded by a dry expanding pavement fissure. Low grinding air and several fast mineral crackles grow denser into the move. No final collision. No music, speech or ambience.
```

#### `fault_crush.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.65 s | I → I ms | 100% | sub/bass, stone snap in upper mids | 0 / 24 ms | Target | One shot | Both factions |

```text
One massive shield and stone-floor crush, clean deep bass and a hard angular break at the front. Integrate a ground pulse and short close dust scrape in the same hit. Keep the decay contained. No music, speech or ambience.
```

### Pawn · Crosscut

Layers give controllable right/left contact edges and allow one reusable draw clip to serve sheath return. Complete cue works as a fixed-speed alternative.

#### `crosscut_draw.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | 120 / 960 → 140 / 980 ms | 43% | upper-mid metallic transient | 0 / 10 ms | Attacker hands | One shot | Both blade passes or draw/return |

```text
A single short polished steel draw from a metal-edged scabbard, with a distinct light click, brief bright scrape and tight dry end. Clean transient, close source. No music, speech or ambience.
```

#### `crosscut_swish.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | 350 / 510 → 455 / 625 ms | 63% | upper-mid air with flexible pitch | 4 / 9 ms | Active blade → victim | One shot | Both blade passes or draw/return |

```text
One quick short-sword air cut with a tight rise, crisp edge and brief fall. Silver air and lightly textured friction. Single motion, dry, no contact or other swing. No music, speech or ambience.
```

#### `crosscut_contact.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | 480 / 650 → 480 / 650 ms | 97% | upper-mid tick + low-mid bite | 0 / 11 ms | Victim | One shot | Both blade passes or draw/return |

```text
Single metal edge striking dense mineral stone. Extremely clear metallic attack, one peppering of tiny sparks and a short low-mid bite. Dry, isolated and quickly silent. No music, speech or ambience.
```

### Shared assets

#### `stone_fragments.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | defeat → defeat+20 ms | 49% | falling randomized mids / treble | 0 / 20 ms | Victim | One shot | Multiple pieces |

```text
Close dry scattering of small angular marble and basalt chips across stone. A compact initial crack followed by a few progressively softer grains. No collapse-scale boom or long room sound. No music, speech or ambience.
```

#### `floor_pulse.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | shockwave → shockwave+25 ms | 53% | short falling bass and low mids | 3 / 22 ms | Victim floor | One shot | Multiple pieces |

```text
One subdued radial pulse through stone tile with a rounded low body, short air movement and soft decay. No sharp collision, repeated pulse, rumble bed or audible echoes. No music, speech or ambience.
```

#### `stone_step.wav`

| Generate | Animation trigger → peak | Relative level | Pitch and frequency | Fade in / out | Position | Loop | Reuse |
|---:|---|---:|---|---|---|---|---|
| 0.50 s | stride crossing → stride crossing+8 ms | 38% | low-mid transient with slight dry grit | 0 / 10 ms | Moving piece | One shot | Multiple pieces |

```text
One short heavy carved-stone footfall on a dense slab. A dry low-mid tap, small gritty rear edge and an immediate decay. Single step, no chain or sliding. No music, speech or ambience.
```

### Editing and reuse

- **King.** Present `royal_crescent` and `royal_strike` as separate stems. Let royal-bronze decay carry recovery, with the shared floor pulse and stone fragments on their own events.
- **Queen.** Trim the descent to the 190 ms release-to-contact window, with the apex of its body just before impact. Use the same burst for both teams. Retain its glass tail under the wave. Reuse a quiet high-pass edit of the shared fragments if more separation is needed at defeat, so they resemble magical flakes.
- **Bishop.** Use one electric grain that can take a short time fit. Open at release and close at impact, with a 4–8 ms edge and no hard reset at the seam. The launch is orb-centered. The hit stays on the victim, and the existing hit tail supplies branching decay. Extend the sound of contact only with that tail. Use the shared pulse at low level and a small chip/static accent at removal if it reads clearly.
- **Knight and Rook.** Their landing/crush assets already contain a local floor effect. Use independent pulse only when the chosen clip lacks weight. Trigger the shared footsteps against stride crossings, with quiet randomized level and subtle pitch variance. Keep the Knight’s lift scuff in its own asset.
- **Pawn.** Reuse the draw take at 960 ms, preferably as a shorter damped sheath click. Split the two swishes in the edit with modest clip-speed/EQ differences. Play first contact tighter and softer (about 66%) at 480, then the full 97% version with more low-mid body at 650 ms. Follow the actual right/left weapon path before panning toward the victim.
- **Recovery and room.** Reuse tails and arena reverb for recovery instead of recording a new silent return per piece. Use the same generated close source for both teams and all four environments. Keep residual magic separated from the next click or capture.
