---
name: chess-game-testing
description: End-to-end verification and visual regression testing for Wizard's Chess 3D using Vite dev server, browser automation, console error auditing, and gameplay interaction checks.
---

# Chess Game Testing & Visual Regression

## Checklist
1. **Build & Typecheck**: `npm run build` (`tsc && vite build`) passes with zero errors.
2. **Server & Load**: Start Vite (`npx vite --port 5173`), open in browser, verify 0 console errors / uncaught rejections / missing 404 assets.
3. **Visual Audit**:
   - Capture full-board screenshot (White view & Black view) + close-up screenshot; compare against reference video frames for proportions, gold trim clarity, obsidian readability, marble warmth, and board runes.
4. **Gameplay Verification**:
   - All 32 pieces occupy correct initial squares (`a1..h8`), bases fit cleanly inside squares without excessive overlap.
   - Click-to-select and drag-and-drop move (valid move, invalid move snap-back, camera orbit does not trigger while dragging a piece).
   - Capture move triggers combat animation, particle shatter, HUD captured-piece tally, and sound/log update.
   - Attack Showcase triggers all 6 piece finishers without corrupting match state.
   - Undo, New Match, Camera View cycling, Cinematic/Action toggle, and Low/Medium/High graphics presets all work cleanly.
   - Verify FPS / frame time and `renderer.info.memory` stability.
