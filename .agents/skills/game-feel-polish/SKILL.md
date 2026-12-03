---
name: game-feel-polish
description: Tactile UI micro-interactions, custom easing curves, active press feedback, keyboard shortcuts, and non-blocking HUD state transitions following Emil Design Engineering.
---

# Game Feel & Interaction Polish

## Motion & Input Standards
- **Easing Curves**:
  - `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` for all HUD drawers, modals, and tooltips.
  - `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` for state toggles.
- **Timing Discipline**:
  - Button press (`:active`): `transform: scale(0.97)` in `120ms`.
  - Hover transitions: `150ms` gated behind `@media (hover: hover) and (pointer: fine)`.
  - Drawers & Settings modal: enter `220ms`, exit `160ms` (exit faster than enter), starting from `scale(0.96)` + `opacity: 0` (never `scale(0)`).
  - Keyboard shortcuts (`Esc` to close modal, `U` to undo, `V` to cycle view, `M` to mute, `F` for fullscreen): instantaneous response with zero sluggish animation delay.
- **Zero Render-Loop DOM Churn**: Never write DOM text or `innerHTML` on every animation frame. Only update the optional Developer Perf Overlay at throttled `0.5s` intervals when visible.
- **Reduced Motion**: Respect `@media (prefers-reduced-motion: reduce)` and provide a gameplay "Fast / Reduced Camera Motion" preference.
