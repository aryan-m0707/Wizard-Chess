---
name: character-animation
description: Living enchanted-statue idle animations, staggered phase offsets, armature/articulated movement, capture choreography, and state-machine safety for Three.js chess pieces.
---

# Character & Statue Animation

## Principles for Enchanted Stone Statues
- Pieces are **carved stone/metal statues animated by magic**, NOT rubbery flesh characters:
  - NEVER apply noticeable whole-body squash-and-stretch scaling.
  - Animate articulated parts (head tilt/scan, subtle upper-torso poise, weapon/staff/shield micro-shift, steed neck nod) or armature bones with rigid weights, plus subtle emissive pulse.
  - Stagger idle phase per piece (`phase = file * 0.73 + rank * 1.37`) so all 32 pieces breathe organically out of sync.

## State Machine & Authoritative State Isolation
- States: `idle`, `selected`, `moving`, `attacking`, `hit`, `casting`, `defeat`, `victory`.
- Smoothly blend/reset back to stored `restPoses` (or `AnimationAction.crossFadeTo`) when transitioning states.
- **Critical**: Visual animations MUST NEVER mutate `chess.js` authoritative board state, and `isAnimating` / pointer locks must never leave orphaned transforms or stuck controls if cancelled or reset.
- Capture choreography: brief focus tween (skippable / toggleable via Cinematic vs Action setting), windup -> synchronized impact flash + particles + audio -> victim hit reaction + stone-crumble disintegration -> advance to destination -> smooth return to gameplay camera.
