# Persistent Project Instructions — Wizard's Chess 3D

## Active Skills & Precedence
1. **3D Characters, Board & Gameplay Preservation**:
   - Follow `.agents/skills/threejs-game-graphics/SKILL.md`, `.agents/skills/character-animation/SKILL.md`, and `.agents/skills/cinematic-combat-vfx/SKILL.md`.
   - NEVER alter the 3D chess piece silhouettes, Blender-exported GLB meshes, gold architectural trims, idle breathing animations, drag-and-drop mechanics, or `chess.js` rules.
2. **UI/UX & Frontend Engineering**:
   - Follow `DESIGN.md`, `.agents/skills/game-art-direction/SKILL.md`, `.agents/skills/game-hud-design/SKILL.md`, and `.agents/skills/game-feel-polish/SKILL.md`.
   - Apply global design craft (`frontend-design`, `impeccable`, `emil-design-eng`, `ui-ux-pro-max`, `taste-skill`): no generic rounded SaaS pills, no emoji icons, no empty containers, no `transition: all`, no one-sided border cards, and strict contrast >= 4.5:1.
3. **WebGL & Runtime Performance**:
   - Follow `.agents/skills/webgl-performance/SKILL.md` and `.agents/skills/pbr-materials-lighting/SKILL.md`.
   - Keep draw calls minimal via static geometry merging per articulated bone and `InstancedMesh` batching for repeated board/arena geometry.
   - Keep FPS/draw-call diagnostics hidden by default behind the optional Developer Performance Overlay setting.
4. **Verification**:
   - Follow `.agents/skills/chess-game-testing/SKILL.md` and `.agents/skills/visual-quality-audit/SKILL.md`.
   - Always run `npm run build` and inspect live multi-viewport browser renders + real benchmarks after visual or rendering changes.
5. **Git & Release Workflow (Automatic & Permanent)**:
   - Remote: `origin` -> `https://github.com/aryan-m0707/Wizard-Chess.git` (Private, default branch `master`).
   - **Pre-Modification Checkpoint**: Automatically create a Git checkpoint commit before any major modification or refactor.
   - **Automatic Commit & Push**: Automatically commit each meaningful completed edit, feature, bug fix, visual improvement, or optimization **after** validation (`npm run build` / browser checks) — do not wait for the user to ask.
   - **Atomic Conventional Commits**: Do not combine unrelated changes into one large commit; use clear conventional commit messages (`feat:`, `fix:`, `perf:`, `refactor:`, `docs:`, `chore:`).
   - **Push & Verify**: Automatically push successful commits to `origin master`, verify the push succeeded, and report any failures immediately.
   - **History & Logging**: Preserve Git author identity and original timestamps; update `DEVELOPMENT_LOG.md` with daily development progress.
   - **Safety**: Never commit credentials, API keys, broken implementations, or unauthorized assets; never fabricate contributions, create meaningless commits, force-push, delete existing history, or make the repository public.
