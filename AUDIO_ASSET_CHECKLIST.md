# Audio asset checklist

Generate the layered set as the default. A source asset is one accepted recording. EQ copies, pan variants, sheathing edits, hover trims and loop masters made from one recording do not add generations. Runtime reverb and original procedural fallbacks require no external generation.

| Priority | Music | Combat including shared | Gameplay | Unique assets | Requested seconds |
|---|---:|---:|---:|---:|---:|
| Essential | 4 | 17 | 7 | 28 | 1044.82 |
| Enhancement | 0 | 4 | 5 | 9 | 6.40 |
| Premium | 0 | 2 | 0 | 2 | 1.15 |
| **Total** | **4** | **23** | **12** | **39** | **1052.37** |

The four tracks total 17 min 8.00 sec. Combat requests total 13.27 s. Gameplay requests total 11.10 s. Combined request time for one accepted version of each source is **17 min 32.37 sec**. Actual tool output and charged duration depend on settings, variations, retries and the chosen takes. These totals use target lengths and carry no credit-price estimate.

### Recommended generation order

1. Establish the sound palette with `stormbolt_release.wav`, `stormbolt_hit.wav`, `celestial_burst.wav` and `stone_fragments.wav`. Listen against a single rendered contact from each spell and check that both read quietly.
2. Add the essential charge, travel, weapon and impact layers for the six pieces. Reuse `crosscut_swish.wav` and `crosscut_contact.wav` twice with separate edits. Use the Rook and Knight impact sounds’ own dust/wave tail before ordering `floor_pulse.wav`.
3. Generate and approve the four Suno loops. Start with The Gilded Vigil to establish dynamics, then The Meridian Accord, The Oath in Amethyst and The Old Court’s Measure.
4. Generate essential placement, selection, check, menu and outcome sounds. Build pickup, castling, buttons and close from accepted pieces. Use the existing synthesis for unobtrusive cues pending approval of enhancement files.
5. Generate the recommended enhancements where the dry A/B exposes a gap. Add the two premium layers only after listening to the current mixes. The low-time cue is optional and derived from check.
6. If single-file concept previews are required, the six complete prompts add six files and 10.20 s at their target lengths. With those six extra audition renders the estimate is 45 sources and 17 min 42.57 sec. For an approved fixed-speed Knight or Pawn take, use the complete file as a substitute for its dedicated layer group and retain shared assets if other pieces use them.

### Unique inventory

| Approve | Source filename | Category | Priority | Generation duration | Use |
|---|---|---|---|---:|---|
| [ ] | `music_a_the_gilded_vigil.wav` | Music | Essential | 260.00 s | Royal Forbidden Cathedral |
| [ ] | `music_b_the_meridian_accord.wav` | Music | Essential | 280.00 s | Celestial Sanctum |
| [ ] | `music_c_the_oath_in_amethyst.wav` | Music | Essential | 240.00 s | Forgotten Wizard’s Chamber |
| [ ] | `music_d_the_old_courts_measure.wav` | Music | Essential | 248.00 s | Legacy Cathedral |
| [ ] | `royal_crown.wav` | Combat | Essential | 0.75 s | King |
| [ ] | `royal_crescent.wav` | Combat | Essential | 0.50 s | King |
| [ ] | `royal_strike.wav` | Combat | Essential | 0.65 s | King |
| [ ] | `celestial_wand.wav` | Combat | Essential | 0.74 s | Queen |
| [ ] | `celestial_seal.wav` | Combat | Premium | 0.65 s | Queen |
| [ ] | `celestial_descent.wav` | Combat | Essential | 0.50 s | Queen |
| [ ] | `celestial_burst.wav` | Combat | Essential | 0.68 s | Queen |
| [ ] | `stormbolt_charge.wav` | Combat | Essential | 0.80 s | Bishop |
| [ ] | `stormbolt_release.wav` | Combat | Essential | 0.50 s | Bishop |
| [ ] | `stormbolt_travel.wav` | Combat | Essential | 0.50 s | Bishop |
| [ ] | `stormbolt_hit.wav` | Combat | Essential | 0.55 s | Bishop |
| [ ] | `skyfall_lift.wav` | Combat | Enhancement | 0.65 s | Knight |
| [ ] | `skyfall_drive.wav` | Combat | Essential | 0.50 s | Knight |
| [ ] | `skyfall_landing.wav` | Combat | Essential | 0.55 s | Knight |
| [ ] | `fault_load.wav` | Combat | Enhancement | 0.60 s | Rook |
| [ ] | `fault_drive.wav` | Combat | Essential | 0.50 s | Rook |
| [ ] | `fault_crush.wav` | Combat | Essential | 0.65 s | Rook |
| [ ] | `crosscut_draw.wav` | Combat | Enhancement | 0.50 s | Pawn |
| [ ] | `crosscut_swish.wav` | Combat | Essential | 0.50 s | Pawn |
| [ ] | `crosscut_contact.wav` | Combat | Essential | 0.50 s | Pawn |
| [ ] | `stone_fragments.wav` | Shared combat | Essential | 0.50 s | Victim |
| [ ] | `floor_pulse.wav` | Shared combat | Premium | 0.50 s | Victim floor |
| [ ] | `stone_step.wav` | Shared combat | Enhancement | 0.50 s | Moving piece |
| [ ] | `ui_stone_select.wav` | Gameplay | Essential | 0.50 s | Selection |
| [ ] | `board_piece_set.wav` | Gameplay | Essential | 0.50 s | Placement |
| [ ] | `ui_invalid.wav` | Gameplay | Enhancement | 0.50 s | Invalid movement |
| [ ] | `ui_promotion.wav` | Gameplay | Enhancement | 0.80 s | Promotion |
| [ ] | `ui_check.wav` | Gameplay | Essential | 0.65 s | Check |
| [ ] | `king_sword_drop.wav` | Gameplay | Enhancement | 0.80 s | King defeat |
| [ ] | `king_statue_fall.wav` | Gameplay | Enhancement | 0.95 s | King collapse |
| [ ] | `result_victory.wav` | Gameplay | Essential | 1.70 s | Victory |
| [ ] | `result_defeat.wav` | Gameplay | Essential | 1.70 s | Defeat |
| [ ] | `result_draw.wav` | Gameplay | Essential | 1.35 s | Draw |
| [ ] | `ui_match_start.wav` | Gameplay | Enhancement | 1.10 s | Match initialization |
| [ ] | `ui_menu_motion.wav` | Gameplay | Essential | 0.55 s | Menu opening |

### Reuse across events

| Source | Uses |
|---|---|
| `stone_fragments.wav` | King, Knight, Rook and Pawn defeat. Short, bright differentiated edit for Queen/Bishop only where needed and appropriate to magical sparks. |
| `stone_step.wav` | Board movement and capture strides. Vary level for Rook and King weight. |
| `floor_pulse.wav` | King, Queen and Bishop secondary ring. Use only when needed on Knight and Rook, whose wave coincides with impact. |
| `ui_stone_select.wav` | Selection, pickup, hover, button confirm variants. |
| `board_piece_set.wav` | Standard placement and both castling arrivals. |
| `ui_menu_motion.wav` | Open and derived close. |
| `ui_check.wav` | Check, optional short checkmate accent and optional low-time warning. |
| All combat layers | Both teams, using the camera direction and subtle gain or tonal differences. |

[Suno prompts](SUNO_BACKGROUND_MUSIC_PROMPTS.md) · [Attack prompts](ELEVENLABS_ATTACK_PROMPTS.md) · [Gameplay prompts](GAMEPLAY_SOUND_PROMPTS.md)
