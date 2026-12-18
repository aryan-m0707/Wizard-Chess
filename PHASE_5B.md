# Phase 5B · Combat review

The working branch is `feature/phase-5b-cinematic-combat`. The approved Phase 5A parent was verified as `3f90ae5` locally and on origin. Keep master and all approved branches intact. Stop for manual review before merging, deploying or starting Phase 5C.

## Starting point

The 12 GLBs have neither skins nor animation clips. Both sides use rigid transforms under the same named nodes. The pawn carries two socketed swords, the mounted knight a mace, the rook a shield, the bishop a crook, the queen a crystal staff and the king a greatsword and crown orb. The exported axes and scales differ. Retain GLBs, articulated instance batches, idle motions, audio assets and all Phase 5A environments.

The original presentation aims at the landing square even for en passant. It can react before contact, generates new tube meshes for each bolt, modifies shared emissives and switches some victims out of their instance batches. Baseline Hall A High captures ranged from 1.50 seconds for the knight to 4.13 seconds for the rook. The reference production output contains 95 files and 29,171,905 bytes, including 961,598 bytes of main JS (259.41 kB gzip).

## Reproduction

Build with `npm run build` and serve with `npm run preview -- --host 127.0.0.1 --port 4185 --strictPort`. With Python Playwright and local Edge installed, run `python scripts/phase5b.py path/to/new-results`. This reuses the Phase 5A harness to retain the controller in the automated page only. Each run uses the actual production bundle, 1280 × 720, DPR 1, the normal pace, cinematic camera and preset defaults. Low renders at 1088 × 612. The other tiers render at 1280 × 720. The High preset uses bloom at 0.36. No changes to the environment workload.

Each hall and tier starts with idle and e4, then six legal captures in central test positions with most pieces still on the board. Each capture is followed by a 550 ms camera settle. B also includes Fool’s mate with the full ending on each preset. Three High B showcase cycles and a continuous e4 d5 exd5 Qxd5 line follow. GPU time uses disjoint timer queries when available. Samples include all rendered frames during the interaction. Release is the measured time in milliseconds until the controller finishes and clears the movement lock. Mate measures through the result overlay. Particle counts are peak active debris, dust and sparks including lingering pieces. Effects count active pooled effects and beam groups, with multiple strokes in one dynamic batch counted as one effect.
