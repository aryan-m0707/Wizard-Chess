---
name: cinematic-combat-vfx
description: Differentiated spell and combat VFX in Three.js — rune circles, forked arcane lightning, projectiles, energy trails, stone shattering, and transient point lights without obscuring board readability.
---

# Cinematic Combat & Spell VFX

## Standards
- Differentiate each piece's signature attack & spell visually:
  - **Pawn**: Shield bash & broadsword cleave (amber/crimson slash arc + stone sparks).
  - **Knight**: Rearing leap & meteor trample slam (dust trail, shockwave ring, heavy impact).
  - **Rook**: Fortress seismic crush (ground rune circle, dual shockwave, radial stone quake).
  - **Bishop**: Crozier staff charge, dual spinning rune circles, forked 3D lightning bolts, electric light pillar.
  - **Queen**: Telekinetic levitation + spin of target, scepter arcane beam, violet/gold nova detonation.
  - **King**: Monarch greatsword judgment cleave, royal rune sigil, pillar of light.
- Preserve and enhance all existing spell/attack triggers (`WizardVFX` + `Attack Showcase`), adding:
  - Animated ground rune circles with crisp geometric sigils.
  - Temporary weapon/hand emissive flares during windup/casting.
  - Projectile / energy trails that clear cleanly after impact.
  - Stone-crumbling debris matching the victim's faction material (`whiteStone`/`gold` vs `blackStone`/`bronze`).
- Keep particle counts bounded, reuse shared geometries/materials where possible, and dispose ephemeral geometries/materials on expiry so zero leaks occur.
- Never let VFX objects participate in raycasting (`raycast = () => {}` or keep VFX in separate `vfx.group` excluded from `pickSquare`).
