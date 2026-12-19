# Combat audio timelines

Checkpoint `f60e744`. Times are **animation-clock milliseconds at 1×**. At constant pace `p`, wall-clock target is `animationTimeMs / p`. Markers fire on the first available frame crossing the specified time. Dropped frames can stretch wall duration. Only Pawn has a blade contact before the primary impact.

Twelve production Showcase plays in Edge emitted the same score for both sides on mirrored lanes. Rendered frames near contact confirmed weapon, target and spell positions. The distance spans use the same implementation and legal move geometry. Phase 5B also verified one- and four-diagonal live spell captures. [Phase 5B evidence](PHASE_5B_FINAL.md) · [Runtime timing](src/game/attackTiming.ts) · [Runtime choreography](src/game/combat.ts)

## Showcase at normal speed

| Attack | White | Black | Release | First contact | Main impact | Shockwave | Victim removed | End |
|---|---|---|---:|---:|---:|---:|---:|---:|
| King · Sovereign’s Wrath | d4–d5 | d5–d4 | 780 | 960 | 960 | 1035 | 1140 | 1800 |
| Queen · Celestial Cataclysm | b2–f6 | b7–f3 | 900 | 1090 | 1090 | 1185 | 1330 | 2192.788 |
| Bishop · Arcane Stormbolt | b2–f6 | b7–f3 | 740 | 901.459 | 901.459 | 976.459 | 1141.459 | 1964.246 |
| Knight · Skyfall | c3–d5 | c6–d4 | 510 | 740 | 740 | 740 | 920 | 1280 |
| Rook · Fault Line | d3–d5 | d6–d4 | 630 | 840 | 840 | 840 | 1020 | 1650 |
| Pawn · Crosscut | d4–e5 | d5–e4 | 510 | 480 | 650 | — | 830 | 1310 |

## Distance and scheduling

`D = 1.2 × hypot(file delta, rank delta)` from attacker to **victim**. `L = max(0, D − 2.4)`. `I` is primary impact. `T` is `recovered`. Rook shifts gesture, release and impact by `87L` ms while its first brace and approach stay fixed. Bishop releases at 740 ms. Bolt travel lasts `80 + 12D` ms using linear progression along the lane, scaled to the current orb and victim positions. Impact is `820 + 12D` and completion is `I + 760 + 69L`. Queen descends on a fixed 900–1090 ms eased curve and completes at `1890 + 69L`. The different pillar heights change vertical speed. King’s 780–960 ms crescent also eases toward the target.

Queen’s longest straight capture at D=8.4 ends at 2304 ms. Its seven-step diagonal is longer. Knight always travels the same 2-by-1 offset. Pawn has one diagonal capture distance, with a shorter audio/visual path to the victim in en passant. King only has the two listed distances. In en passant, the victim is beside the attacker while the destination remains diagonal.

| Piece | Case | From → destination (victim when different) | D units | Gesture | Release | Impact | Wave | Defeat | Residual | T |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| King | Adjacent straight | d4–d5 | 1.2 | 680 | 780 | 960 | 1035 | 1140 | 1170 | 1800 |
| King | Adjacent diagonal (max) | d4–e5 | 1.697 | 680 | 780 | 960 | 1035 | 1140 | 1170 | 1800 |
| Queen | Short straight | b3–c3 | 1.2 | 740 | 900 | 1090 | 1185 | 1330 | 1370 | 1890 |
| Queen | Medium diagonal (Showcase distance) | b3–f7 | 6.788 | 740 | 900 | 1090 | 1185 | 1330 | 1370 | 2192.788 |
| Queen | Maximum diagonal | a1–h8 | 11.879 | 740 | 900 | 1090 | 1185 | 1330 | 1370 | 2544.078 |
| Bishop | Short, one diagonal | b3–c4 | 1.697 | 560 | 740 | 840.365 | 915.365 | 1080.365 | 1120.365 | 1600.365 |
| Bishop | Medium, four diagonals (Showcase distance) | b3–f7 | 6.788 | 560 | 740 | 901.459 | 976.459 | 1141.459 | 1181.459 | 1964.246 |
| Bishop | Maximum, seven diagonals | a1–h8 | 11.879 | 560 | 740 | 962.553 | 1037.553 | 1202.553 | 1242.553 | 2376.631 |
| Knight | Only legal range | c3–d5 | 2.683 | 470 | 510 | 740 | 740 | 920 | 950 | 1280 |
| Rook | Short straight | d3–d4 | 1.2 | 600 | 630 | 840 | 840 | 1020 | 1050 | 1650 |
| Rook | Medium straight | d2–d6 | 4.8 | 808.8 | 838.8 | 1048.8 | 1048.8 | 1228.8 | 1258.8 | 1858.8 |
| Rook | Maximum straight | a1–a8 | 8.4 | 1122 | 1152 | 1362 | 1362 | 1542 | 1572 | 2172 |
| Pawn | Normal diagonal | d4–e5 | 1.697 | 350 | 510 | 650 | — | 830 | 860 | 1310 |
| Pawn | En passant, effect distance = one file | e5–d6 (d5) | 1.2 | 350 | 510 | 650 | — | 830 | 860 | 1310 |

## Per-piece sound curves

Levels describe perceived intensity from 0–100. Pitch direction is separate from loudness. `A` is attacker, `V` is victim and `H` is the hall return specified in the master plan. All positions follow the camera. Times include recommended audio tails where appropriate. Symbolic durations are end minus start in ms. The residual event is an anchor, and visual decay can overlap it.

### King · Sovereign’s Wrath

An engraved royal tone with a slow harmonic climb and a wide, low strike. White warm gold, Black amber-orange. Same orb, sword arc, contact and greater backward recoil. Share recordings and optionally warm Black’s charge slightly.

Torso, sword arm and crown ring start at 0. The root closes from 190 to impact. Rune seal, orb and conductors build 80–640. Downstroke starts 680, arc/beam leads the sword 780–960, fade through 1100. Target recoils at 960, crumbles from 1045, breaks at 1140. Recovery pose 1050–1650, attacker settles 1110–1710 and resets at 1800.

| Start | End | Duration | Visual | Sound | Level | Pitch and frequency | Position and space | Envelope | Purpose |
|---:|---:|---:|---|---|---:|---|---|---|---|
| 0 | 80 | 80 | Sword and crown begin lifting | Dry articulated stone/steel seat | 18% | Sustained low mids | A, dry | Gentle attack, tuck quickly | Authority |
| 80 | 780 | 700 | Orb, rune and conductors accumulate, peak charge at 640 | Royal crown tone | 64% | Rising harmonics over steady bass | A, H | Slow swell, rolls down as cleave begins | Deliberate command |
| 680 | 960 | 280 | Swing 680, crescent launch 780, travel to contact | Steel air into charged crescendo | 83% | Rising then falling, mids to low mids | A → V, short H | Gather then sharpen at 780 and stop at hit | Weight and inevitability |
| 960 | 1100 | 140 | Cleft contacts, target recoils and nova ornaments form | Single sword-stone strike | 100% | Upper-mid edge plus bass body | V, H | Instant onset, 25–90 ms body | Judgment |
| 1035 | 1415 | 380 | Radial shockwave | Low stone pulse | 55% | Falling bass | V-floor, wide H return | Soft first 3 ms and fast decay | Scale |
| 1140 | 1420 | 280 | Victim removal / hard fragments | Stone fragments | 49% | Falling mid and treble grains | V, short H | Fast scatter then exponential decay | Physical closure |
| 1170 | 1800 | 630 | Residual marker and recovery, crown fades by 1380, nova by 1530 | Carry bronze/nova tail into reset | 27% | Falling low mids | V and A, H | Overlap existing tail and ease to zero | Royal composure |

### Queen · Celestial Cataclysm

Choir-like overtones from nonvocal sources, glass-edged invocation, descending braided energy and a luminous impact. White violet/cyan, Black rose/amber with shared azures and gold. Same wand/crystal choreography, descent times and target lift/twist. Only the hall changes source height (A 4.20, B 4.55, C 3.95, Legacy 4.25 units).

Wand lift, off-hand and ring spin start at 0. Focus 60–720. Wand builds to 460 and its glyphs fade from 580–720. Target seal invocates at 460, reaches full intensity at 720. Directing gesture 740–900. Pillar front reaches the victim crown at 1090, reaches floor by 1160, fades 1165–1450. Target lifts and twists, crumbles from 1175, vanishes at 1330. Circles fade 1240–1630. Pose recovery 1140–1600, movement settles 1240 to 90 ms before end.

| Start | End | Duration | Visual | Sound | Level | Pitch and frequency | Position and space | Envelope | Purpose |
|---:|---:|---:|---|---|---:|---|---|---|---|
| 0 | 60 | 60 | Wand and ring motion begin | Faint metal movement | 15% | Sustained soft mids | A, dry | Near-silent onset | Poise |
| 60 | 720 | 660 | Wand focus rises, local glyphs soften from 580 | Fine glass chatter and wand tone | 52% | Rising upper mids | A, H | Slow rise to 460, down by 720 | Elegance |
| 460 | 900 | 440 | Target circles form, peak 720, gesture at 740 | Harmonic orbit layers | 60% | Sustained rising harmonic color in mids | Over V, H | Build and hold below the descent | Wonder |
| 900 | 1090 | 190 | Pillar descends to victim height | Three tones spiraling downward | 86% | Falling pitch, growing low mids and air | Over V → V, H | Acceleration then clear cutoff at target | Inevitable descent |
| 1090 | 1240 | 150 | Detonation, lift/twist, beam reaches board at 1160 | Dense arcane burst with crystalline edge | 100% | Bass body plus short upper-mid/treble transient | V, H | Fast spike, bloom, quick reduction | Magnitude |
| 1185 | 1565 | 380 | Ground runes and shockwave | Deep circular pulse | 58% | Falling bass | V-floor, wide H return | Round attack and clean fall | Expanding energy |
| 1330 | 1630 | 300 | Removal sparks, fading orbital seals | High crystal chips derived from burst and fragments | 45% | Falling treble, low mids recede | V, H | Peppered grains with fewer onsets | Dissolution |
| 1370 | T | T − (1370) | Residual cue, nova ends 1660, pose and move settle | Air and glass decay | 22% | Falling pitch and loudness | V-stereo return, H | Smooth fade to silence. Long lanes can stay quiet | Grace |

### Bishop · Arcane Stormbolt

A small charged source, a fast directional snap and short static around a single target. White cyan, Black rose/red with a comparable bright core. Both use the crook orb on RightArm, torso and head. Shoulder pitch follows target height and lane. Share clips with light EQ if desired.

Aim begins at 0. Crook charge 80–550, turn and thrust 560–740. Arc begins at 740 and propagates linearly in animation time. At full contact the forked bolt still connects through recoil and fades from I+40 to I+220. Target jitter/lift starts at I, local discharge holds through I+55 and falls to zero at I+430. Crook glow falls I+20 to I+260. Victim breaks from I+85 until I+240. Shoulder relaxes I+80 to I+500.

| Start | End | Duration | Visual | Sound | Level | Pitch and frequency | Position and space | Envelope | Purpose |
|---:|---:|---:|---|---|---:|---|---|---|---|
| 0 | 80 | 80 | Torso and crook begin aim | Close small stone shift | 16% | Sustained low mids | A, dry | Soft and short | Precision |
| 80 | 740 | 660 | Orb charges, crackle rises, peak 550, wand thrust at 560 | Tight sparse-to-dense electricity | 61% | Rising upper-mid density, steady mid body | Orb, short H | Exponential swell then clear cut at 740 | Concentration |
| 740 | I | I − (740) | Directional release and propagation | Short snap and separate current grain | 86% | Transient treble, sustained upper mids | Orb → V, dry core | Snap instant, grain ends at I | Speed |
| I | I+220 | I+220 − (I) | Target crack, connected bolt through recoil | Hard arc with compact bass body | 97% | Upper-mid transient then falling static | V, short H | Immediate attack, fast body loss, fork tails | One-target precision |
| I+75 | I+455 | I+455 − (I+75) | Small ground ripple, arc cluster | Short floor pulse | 48% | Falling bass | V-floor, short H | Rounded attack and attenuated tail | Localized force |
| I+240 | I+430 | I+430 − (I+240) | Victim disappears in sparks and side arcs dissolve | Tiny electric fragments | 46% | Falling randomized treble | V, dry with a small return | Quick spatter, close tail | Neutralization |
| I+280 | T | T − (I+280) | Residual beat, new arcs gone by I+430, shoulder rests by I+500 | Static decay and quiet settle | 24% | Falling pitch and density | V → A, short H | Finish static near I+430, leave travel/steps audible | Release of tension |

### Knight · Skyfall

A nimble stone mount, rising air and a tightly localized landing. White light blue, Black red-orange. Same rear, limb tuck, right-arm arc, dust, sparks and landing range. Use the same source set.

Steed rears at 40–300, lane closes 240–740. Lift 250, dust at 270, apex 505, descent ends at 760. Weapon drive 470–760, energy reach 645–740 and fades by 825. Impact/dust/wave start together at 740. Victim crumbles 825–920 and fragments at 920. Pose settles 800–1140, root settles 740–1190 and resets at 1280.

| Start | End | Duration | Visual | Sound | Level | Pitch and frequency | Position and space | Envelope | Purpose |
|---:|---:|---:|---|---|---:|---|---|---|---|
| 0 | 250 | 250 | Turn, rear begins at 40, drive starts 240 | Carved mount articulation | 36% | Rising low mids | A, short H | Slow then tighten | Readiness |
| 250 | 505 | 255 | Lift, dust 270, apex 505 | Light dust scuff and rising pressure | 59% | Rising midrange air | A → moving mount, dry | Puff fast, air sustains briefly | Agility |
| 470 | 740 | 270 | Weapon drive and fall, reach from 645 | Arc-edged fast air cut | 78% | Falling pitch, rising upper mids | Weapon → V, short H | Accelerate and cut on collision | Accuracy |
| 740 | 920 | 180 | Main impact, dust and shockwave together, mount touches ground by 760 | Combined landing and weapon bite | 95% | Bass body with sharp stone transient | V, H | Single main onset, quickly damp | Speed turns into weight |
| 920 | 1190 | 270 | Victim removal and stone fragments. Pose recovers by 1140 | Light ceramic chips | 49% | Descending mid and treble | V, short H | Fast scatter, leave final movement quiet | Clean finish |
| 950 | 1280 | 330 | Residual marker follows contact flash decay, root settles | Landing air/fragment return | 21% | Falling low mids | V, short H | Fade to silence before next input | Control |

### Rook · Fault Line

Dense stone load, heavy travel and a compact pavement fracture. White pale blue, Black gold-amber. Same shield-arm drive, cracks, dust, impact and fragment count. Lane length shifts attack events identically for both.

Brace begins at 0, reaches its first maximum at 360, travel starts at 330. Floor fissures open and brace unloads at I−240. Shield strike grows I−210 through I+20, falls I+100 to I+580. Shockwave and dust are simultaneous with primary impact. Victim crumbles I+85 to I+180. Fissures fade I+60 to I+360. Attacker settles from I+150 until 90 ms before completion. Step thresholds follow stride, so long lunges contain more weighted steps.

| Start | End | Duration | Visual | Sound | Level | Pitch and frequency | Position and space | Envelope | Purpose |
|---:|---:|---:|---|---|---:|---|---|---|---|
| 0 | 360 | 360 | Heavy brace reaches first maximum | Dense stone compression | 64% | Sustained low mids with tightening overtones | A, small H | Heavy swell with short release | Mass |
| 330 | I−240 | I−240 − (330) | Advancing stone. Some steps occur later than this interval | Discrete heavy steps when stride crosses | 45% | Transient low mids | Moving A, small H | Single attack per crossed gate | Inertia |
| I−240 | I | I − (I−240) | Brace unloads, cracks grow, drive I−210 | Wall of dense air and fracture grit | 79% | Falling bass and sharpening upper mids | Moving A → V, short H | Grow and clear the hit | Force builds |
| I | I+180 | I+180 − (I) | Primary shield crush, wave and dust together | Deep hit with sharp stone break | 100% | Sub/bass and upper mids | V, H | Fast front plus short compressed low tail | Crushing force |
| I+180 | I+460 | I+460 − (I+180) | Victim removed with 13 debris particles | Damp heavy chips | 56% | Falling low mids to upper grit | V, short H | One front and sparse scatter | Material weight |
| I+210 | T | T − (I+210) | Residual marker, fissures fade by I+360, pose by I+580 | Ground resonance and settle steps | 23% | Falling bass with dry transients | Floor and moving A, H | Low tail falls away with steps left clear | Completion |

### Pawn · Crosscut

Two crisp sword accents, distinct weights and a short dry finish. White blue-cyan trails, Black ember-orange. Both draw two blades with the right-hand cut leading. Normal and en passant share timing. Victim position changes in en passant.

Draw motion 0–260, hand socket attachment first frame at or after 120, grip blend through 310. Wind 180–360, right cut 350–540, right trail grows 290–420 and fades 540–730. First reach starts at 385, sparks and light torso flinch at 480. Left cross 510–720, left trail grows 440–570 and fades 710–860, reach starts at 555. Finishing impact 650, target crumbles from 735 and is removed at 830. Fold 760–980, resocket from 940 with sound at 960, grip blend to 1140. Arms ease out 1000–1240. Reset at 1310.

| Start | End | Duration | Visual | Sound | Level | Pitch and frequency | Position and space | Envelope | Purpose |
|---:|---:|---:|---|---|---:|---|---|---|---|
| 0 | 310 | 310 | Dual draw, grip begins at 120 | Two closely spaced sheath accents inside one draw | 43% | Upper-mid transient and short scrape | A, dry | Very quick attack, dry out | Readiness |
| 350 | 480 | 130 | Right cut and reaching streak | Fast right-biased air | 61% | Rising upper mids | Right blade → V, dry | Thin and accelerating | Precision |
| 480 | 550 | 70 | First sparks and brief flinch | Light metal tick with grit | 66% | Sharp treble / upper-mid transient | V, short H | Short hit and fast release | First beat |
| 510 | 650 | 140 | Left crossing motion, reach begins 555 | Lower-feeling steel swish | 77% | Falling mids with bright front edge | Left blade → V, dry | Accelerate through crossing | Commitment |
| 650 | 830 | 180 | Finishing contact and flash, target crumbles from 735 | Harder metal-on-stone bite | 97% | Upper mids plus low-mid body | V, H | Immediate front and a short dense body | Finish |
| 830 | 1060 | 230 | Victim removal and chips, residual marker at 860 | Small dry stone spatter | 49% | Falling mids/treble | V, short H | Tight decay without masking sheaths | Closure |
| 940 | 1310 | 370 | Blades reattach from 940, sheath cue 960, arms settle by 1240 | Quiet sheath seat derived from draw | 38% | Short upper-mid click, falling scrape | A, dry | Single small seat and decay | Reset |

## Existing cues to account for

- King, Knight, Rook and Bishop begin windup audio on the first capture frame. Pawn emits draw/regrip at 120 and 960 ms and starts the existing paired sample at 390 ms. Queen tries its full sample at 0 ms, with procedural cast and beam fallbacks. The 1× sample leads for King, Knight, Rook and Bishop are 120, 80, 100 and 125 ms before impact. Those leads scale by `pace / cueRate` in the animation clock. Bishop’s pre-existing sample can start earlier than the new visual release.
- The Bishop sound keys currently point to Queen-named files, while Queen’s split sound keys reference Bishop-named files. Align the proposed assets to visual events and use explicit new filenames. Reserve separate launcher, flight and target transients for Stormbolt. [Current cue routing](src/game/audio.ts)
- Rook and Knight wave/dust and impact share one onset. King and Bishop waves follow at `I+75`. Queen follows at `I+95`. Pawn has no wave marker. Physical victims release stone debris. Queen and Bishop victims release magic sparks. A separate defeat accent belongs at removal. Steps derive from `stride >= step + 0.92` except Knight, which uses the leap animation.
- King checkmate defeat is a separate sequence. From its start with a sword at ending scale `s`, sword contact is `1281.6s`, collapse `2715s` and completion `2990s` animation ms. The minimum scale is 0.35. If a sword is absent, omit that section and subtract `780s` from collapse and end. In a future implementation use the landing callbacks with ending mode and skip state. [King checkmate animation](src/game/animations.ts)

[Timing manifest](audio_timing_manifest.json) · [Synchronized prompts](ELEVENLABS_ATTACK_PROMPTS.md)
