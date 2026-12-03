---
name: visual-quality-audit
description: Multi-viewport visual inspection, anti-slop checklist, contrast/hierarchy verification, and measured FPS/draw-call benchmarking for Wizard's Chess 3D.
---

# Visual Quality & Performance Audit

## Audit Protocol
1. **Build Gate**: Run `npm run build` (`tsc && vite build`) with zero TypeScript or bundler errors.
2. **Multi-Viewport Browser Verification**:
   - Desktop (`1440x900`), Laptop (`1280x720`), Tablet (`820x720`), Mobile (`390x844`).
   - Verify zero console errors, zero failed network requests, zero horizontal overflow, and zero occlusion of rank 1/8 chess pieces.
3. **Interactive Control Verification**:
   - Test Settings tabs (Match, Graphics, Audio, Camera & Gameplay), every slider/toggle, Attack Showcase launcher, Chronicle/Combat Log collapse, Undo, New Match, Fullscreen toggle, and Developer Perf Overlay toggle.
   - Verify actual gameplay: piece select, drag-and-drop move, capture + cinematic HUD minimization + HUD restoration.
4. **Measured Performance Benchmarking**:
   - Compare baseline vs. optimized High-preset FPS, draw calls, triangles, geometries, and textures using `window.__WIZARD_CHESS_DEBUG__` and live Dev Perf Overlay.
   - Confirm Perf Overlay is hidden by default and only rendered/updated when enabled.
