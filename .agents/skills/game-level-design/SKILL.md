---
name: game-level-design
description: Chess arena spatial readability, board framing, square-to-HUD safe zones, and camera preset ergonomics across desktop, tablet, and mobile viewports.
---

# Game Level & Arena Framing Design

## Spatial Safe Zones
- **Top Safe Zone**: Keep the top header band <= `52px` tall on desktop and compact on mobile (`<= 56px`) so Black's rank 8 pieces and rear corner braziers are never occluded.
- **Side Safe Zones**: On viewports `>= 1100px`, side panels stay within `210px–236px` outer margins so the 8x8 board + `a–h` / `1–8` notation apron remain completely clear.
- **Bottom Safe Zone**: Keep bottom hints minimal (`<= 28px` corner or subtle unobtrusive strip) so rank 1 pieces and `a–h` coordinates remain readable.
- **Camera Ergonomics**: Maintain responsive FOV/distance adaptation or clean framing on narrow mobile screens so files `a` and `h` remain playable, while preserving all 4 camera presets and drag-orbit bounds.
