# DESIGN.md — Wizard's Chess 3D Interface & HUD Specification

## 1. Visual Identity & Creative Direction
- **Surface Mode**: *Operate / Real-time 3D Game HUD* — dark-fantasy strategy aesthetic inspired by the restrained iron-and-brass discipline of *Elden Ring*, *Dark Souls*, and *Baldur's Gate 3*.
- **Design Thesis**: The 3D gothic arena and enchanted stone statues are the centerpiece. The HUD uses razor-thin antique brass borders, charcoal-obsidian stone plates, carved corner notches, and crisp serif/sans hierarchy so the interface feels forged for the chamber rather than overlaid as a web dashboard.

## 2. Color Tokens
| Token | Hex / Value | Role |
|---|---|---|
| `--bg-abyss` | `#0b0d12` | Deep canvas backdrop |
| `--surface-slate` | `rgba(14, 16, 22, 0.88)` | Primary HUD plate surface (high legibility without heavy blur) |
| `--surface-elevated` | `rgba(21, 24, 33, 0.96)` | Modals, settings drawer, active hover plates |
| `--surface-recessed` | `rgba(8, 10, 14, 0.76)` | Recessed lists, slider wells, inactive segment tracks |
| `--gold-antique` | `#c59b49` | Hairline ornamentation, active indicators, key rules |
| `--gold-bright` | `#e4c37b` | High-emphasis titles, active tab labels, primary triggers |
| `--gold-dim` | `rgba(197, 155, 73, 0.28)` | Restrained outer hairlines & notched borders |
| `--ink-primary` | `#ebe4d6` | Warm parchment primary text |
| `--ink-secondary` | `#9c9485` | Muted labels, move numbers, secondary metadata |
| `--crimson` | `#c94444` | Check warnings, capture indicators |
| `--arcane` | `#5ec2e6` | Subtle Marble arcane accent |
| `--emerald` | `#55b88e` | Positive material advantage |

## 3. Typography
- **Display Voice**: `Cinzel` (`500`, `600`, `700`) — used strictly for game title, modal headings, turn banner, and checkmate crest.
- **UI & Data Voice**: `Inter` (`400`, `500`, `600`) with `font-variant-numeric: tabular-nums` for move coordinates, material advantage, audio percentages, and FPS metrics.
- **Hierarchy Rules**: No `all-caps` eyebrow kickers above headings; use clear size/weight contrast and hairline gold rules to separate sections.

## 4. Layout & Control Architecture
- **Top HUD Rail (<= 48px high)**:
  - **Left**: Compact Crest (custom SVG crown/rook sigil) + `Wizard's Chess` title.
  - **Center**: Turn Crest Indicator (Marble Ivory / Obsidian Basalt emblem + turn status + pulsing `CHECK` sigil when in check).
  - **Right**: Essential gameplay actions only — `Undo` (`U`), `View` (`V`), `Mute` (`M`), `Fullscreen`, `Settings` (Gear), and `New Match`.
- **Left Wing (Collapsible)**:
  - *Fallen & Advantage*: Only displays captured piece rows when pieces have been captured (compact SVG/chess glyph tokens + tabular `+N` material delta). No empty dead boxes at match start.
  - *Combat Log*: Compact collapsible scroll feed with hairline horizontal dividers (no one-sided left borders).
- **Right Wing (Collapsible)**:
  - *Chronicle*: Collapsible algebraic move table (`1. e4 e5`) with tabular numerals. On tablet/mobile (`<= 1024px`), accessible via compact drawer toggles so no info is lost.
- **Unified Chamber Settings Modal (4 Tabs)**:
  1. **Match**: Game Mode (Vs. AI / 2 Players), AI Strength, Play As side, Apply & New Match.
  2. **Graphics**: Master Quality Preset (Low/Medium/High), Shadow Quality (Off/Low/Med/High), Particle Effects (Low/Med/High), Bloom Intensity slider, Render Resolution scale, Developer Perf Overlay toggle.
  3. **Audio**: Master Mute toggle, Master Volume, Music Drone Volume, Combat SFX Volume, Ambient Torch Volume.
  4. **Camera & Showcase**: Camera Angle Preset selector, Combat Camera Style (Cinematic / Action), Camera Damping/Speed preference, Auto-Hide HUD in Cinematics toggle, and **Wizard Attack Showcase** (6 piece finishers moved out of the primary top bar into this secondary panel).

## 5. Motion & Cinematic HUD Behavior
- Press feedback: `transform: scale(0.97)` (`110ms` `--ease-out`).
- Modal/Drawer entrance: `opacity: 0; transform: scale(0.97) translateY(4px)` -> settled in `200ms` `--ease-out` (exit `150ms`).
- **Cinematic Auto-Minimize**: During captures, spell casting, and Attack Showcase previews, `#app[data-cinematic-hud="true"]` smoothly fades out side wings, top actions, and footer hint (`opacity: 0`), leaving only a minimal unobtrusive battle caption at top-center, then restores cleanly when the animation finishes.

## 6. The Forbidden Cathedral Environment & Scalability
- **Architectural Framing**: The enchanted chessboard rests atop a stepped octagonal slate-and-charcoal-marble Sanctuary Dais bordered by an inlaid antique bronze compass ring, inside a 3D Gothic nave (`cathedral_floor`, 14 clustered `pier_compound` bays, 10 recessed side-aisle `cathedral_bay` arcades with diamond-leaded stained-glass lancets, 5 quadripartite `vault_bay` ceilings, North `forbidden_apse` with altar and `forbidden_gate`, and South `south_choir` closure).
- **Lighting & Atmosphere**: Cold blue moonlight directional key (`#aecbff`) + Poly Haven `rostock_arches_512.hdr` PMREM reflections balanced against warm antique brazier/candelabra amber point fills (`#ff9244`), subtle volumetric moonlight shafts, drifting ground mist outside board bounds, floating dust motes, ember sparks, and restrained cyan/amber rune energy pulses.
- **Graphics Scalability (`Auto` | `Low` | `Medium` | `High`)**:
  - **Auto**: Probes WebGL renderer string, hardware concurrency, and memory on activation, then adapts effective tier (`high` / `medium` / `low`) via hysteresis (`< 28 FPS` for 2s steps down; `>= 54 FPS` for 5s steps up).
  - **High**: Full architecture + props, `2048x2048` moonlight shadows, volumetric shafts, mist, 130 dust motes, 48 embers, wisps, and selective bloom.
  - **Medium**: Full props, `1024x1024` shadows, reduced particles (60 dust / 24 embers), bloom bypassed.
  - **Low**: Core cathedral shell + baked `cathedral_floor_lightmap.jpg` + Blender vertex AO, shadows off, particles/shafts/banners/chandeliers hidden, `0.85x` resolution scale.
- **Environmental Audio**: Four seamless CC0 OGG loops (`cathedral_ambience.ogg`, `cathedral_wind.ogg`, `hearth_crackle.ogg`, `arcane_hum.ogg`) decoded on first user interaction and mixed through `WizardAudio`'s `ambientGain` and `musicGain` buses.


## 7. Stockfish AI, Main Menu & Match-Ending Cinematics (2026-12-05)
- **Stockfish 17.1 Lite WASM & Elo Progression (`400–3000`)**:
  - Dedicated Web Worker (`public/engine/stockfish-17.1-lite-single-03e3232.js` + `.wasm`, `Hash = 16`, `Threads = 1`) with request-ID cancellation on Undo, New Match, Main Menu, and Timeout.
  - Custom fantasy horizontal Elo slider (`400–3000`, step `100`, default `1200`) with 9 evolving rank emblems (`Newbie`, `Beginner`, `Apprentice`, `Intermediate`, `Advanced`, `Expert`, `Master`, `Grandmaster`, `Archmage`) synchronized between **Prepare New Match** and **Chamber Settings → Match**.
  - Ratings `>= 1320` use native `UCI_LimitStrength` + `UCI_Elo`; ratings `400–1300` use calibrated `MultiPV` tactical-mistake selection (documented as estimated approximations).
- **Cinematic Main Menu & Redesigned Modals**:
  - Live Forbidden Cathedral 3D background with slow controlled camera drift (`Play`, conditional `Continue Match`, `Chamber Settings`, `Attack Showcase`, `Credits`).
  - Custom fantasy horizontal sliders (`src/ui/fantasySlider.ts`) for Volume & Bloom, faction-styled **Marble — White** / **Obsidian — Black** cards, active-match confirmation guard, and subtle Web Audio UI cues.
- **Unified Match-Ending Cinematics & Battle Review**:
  - Single-trigger `runUnifiedMatchEnding()` supporting `Full Cinematic`, `Short Cinematic`, and `Disabled` modes plus **Skip Cinematic** (`Space` / `Esc` / button).
  - **Checkmate**: Recognition -> Low-angle Fallen King -> Sword Disarmament -> Collapse -> Victorious Kingdom Aura -> Result Overlay (`The Marble Kingdom Prevails.` / `The Obsidian Kingdom Reigns.` / `The Crown Has Fallen.`).
  - **Draw**: Peaceful reveal of both standing kings (`A Kingdom Undivided.`) with exact reason (Stalemate, Insufficient Material, Threefold Repetition, Fifty-Move Rule).
  - **Timeout**: Extinguishes losing faction's brazier flame and highlights expired plaque.
  - **Review Battle**: Read-only Chronicle ply stepper (`|<`, `<`, `>`, `>|`) without mutating completed match state.
