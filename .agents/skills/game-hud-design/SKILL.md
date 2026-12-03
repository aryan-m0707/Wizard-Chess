---
name: game-hud-design
description: Dark-fantasy game HUD architecture, diegetic framing, compact periphery panels, tabbed settings drawer, and responsive layout that maximizes 3D chessboard visibility.
---

# Game HUD Design

## Core Principles (Operate / Game HUD Mode)
- **Board-First Viewport**: Keep >= 82% of the viewport unobstructed at desktop resolutions. HUD clusters hug edges/corners with restrained opaque-slate surfaces and sharp/chamfered dark-metal framing (`2px`–`4px` corners, hairline antique-gold dividers).
- **Control Frequency Triage**:
  - **Tier 1 (Always Accessible)**: Turn & Check banner, Undo, Camera View cycle, Quick Mute, Settings/Menu trigger, New Match (or inside compact top rail).
  - **Tier 2 (Secondary / Contextual)**: Graphics presets & granular toggles, Audio mixer, Camera style (Cinematic vs. Action), AI/Mode setup, Attack Showcase, Developer Perf Overlay.
- **Zero Empty Chrome**: Collapse or tighten captured-piece trays until captures occur; keep Combat Log and Chronicle collapsible (`[data-collapsed]`) and accessible on tablet/mobile via clean drawer toggles rather than vanishing completely.
- **No Template Tells**: No one-sided `border-left` feed cards, no rounded SaaS segmented pills everywhere, no bottom centered pill bar with FPS leaks.

## Cinematic Auto-Minimize
- Add `body[data-cinematic-active="true"]` (or `#app.cinematic-hud`) during capture finishers, spell casts, and Attack Showcase previews.
- Smoothly fade/translate periphery panels (`opacity: 0; pointer-events: none`) via GPU-composited `transform` and `opacity` (`220ms` ease-out enter, `300ms` ease-out restore) while keeping a subtle minimal turn/combat caption visible.
- Never block pointer cleanup or interrupt Three.js animation promises.
