---
name: game-art-direction
description: Dark-fantasy visual identity, cohesive palette, restrained antique gold ornamentation, silhouette discipline, and atmosphere direction for Wizard's Chess 3D.
---

# Game Art Direction — Wizard's Chess 3D

## Visual World
- **Genre & Tone**: Grounded gothic dark-fantasy strategy (inspired by the discipline and restraint of *Elden Ring*, *Dark Souls*, and *Baldur's Gate 3* — never bright mobile-RPG kitsch or generic SaaS dark mode).
- **Focal Hierarchy**:
  1. **Primary**: The 3D chessboard and enchanted stone statues (Marble Ivory vs. Obsidian Basalt).
  2. **Secondary**: Active turn, check state, legal move indicators, and captured material tally.
  3. **Tertiary**: Move chronicle, combat log, and match/system menus.

## Palette Discipline
- **Obsidian Slate Ground**: `#0d0f14` to `#13161e` (deep cool basalt, never pure `#000000` or generic purple-black).
- **Aged Parchment Ink**: `#e8e1d3` primary text, `#9a9386` muted secondary text.
- **Restrained Antique Gold**: `#c79d4b` hairline rules, active glyphs, subtle metallic highlights; `#e3be6e` high-emphasis text/accents. Never neon yellow or full-width plastic gradients.
- **Combat Crimson**: `#b83b3b` / `#e05252` reserved strictly for Check warnings, capture threats, and destructive confirmations.
- **Arcane Azure**: `#5eb8d9` reserved strictly for Marble arcane highlights and subtle status accents.

## Anti-Patterns
- No generic pill-shaped (`999px`) SaaS badges or floating glassmorphic dashboards.
- No heavy `backdrop-filter: blur()` stacks competing with 3D scene depth.
- No emoji or raw Unicode placeholders for UI icons when crisp custom SVG iconography fits.
- Do not modify 3D character silhouettes, existing gold trims, or board runes during HUD passes.
