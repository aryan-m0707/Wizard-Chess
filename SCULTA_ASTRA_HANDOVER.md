# GPT-6.3 Astra Handover — Sculta 3D Workflow

## 1. Environment & Version Summary

- **Sculta Version:** `0.4.7` (`sculta-3d@0.4.7`, pure-Rust WASM via npm, `GPL-3.0-or-later` dev-time tool).
- **MCP Server:** `npx.cmd -y -p sculta-3d@0.4.7 sculta-mcp` (tools: `eval`, `inspect`, `tx`, `export`).
- **CLI Fallback:** `npx -y sculta-3d@0.4.7 <eval|spec|lint|...>`
- **Language Reference / Skill:** `.agents/skills/sculta/SKILL.md` (read once per session).
- **Batch Prototype Builder:** `prototype/sculta/build-assets.mjs`
- **Isolated Showcase:** `prototype/sculta/showcase.html` + `prototype/sculta/showcase.ts` (`http://127.0.0.1:5173/prototype/sculta/showcase.html` under `npm run dev`).

## 2. Cross-Environment Portability

- **Antigravity IDE:** Configured in `C:\Users\Palash\.gemini\antigravity\mcp_config.json` (backup: `mcp_config.json.bak-pre-sculta`). Requires IDE reload to surface native MCP tools.
- **Codex on Windows:** The pinned `npx.cmd` server and repo-scoped Sculta skill are available in Codex. See [Phase 3B setup and verification](SCULTA_SETUP.md#4-codex-mcp-on-windows-phase-3b). Select GPT-6.3 Astra for the design session in the desktop model picker, or launch `codex -m gpt-6.3-astra` from the Chess workspace. [Codex models](https://learn.chatgpt.com/docs/models?surface=cli)
- **ChatGPT Work / Cloud Sandboxes:** Local Antigravity MCP servers are **not** automatically reachable from ChatGPT Work. Either run `npx -y sculta-3d@0.4.7` via CLI in a Node-enabled workspace, or configure a local stdio/bridge client where supported.
- **Security:** Never commit credentials, tokens, or personal `mcp_config.json` files to Git.

## 3. Known Limitations

- `FLOATING_SHELL` lint warnings appear when unioning non-overlapping rings/finials into one named part (harmless for GLB rendering, or split/overlap slightly if strict single-shell lint is desired).
- `PART_INTERSECTION` lint warnings appear when separate material parts (e.g. `keystone_gold` and `arch_stone`) overlap intentionally to avoid coplanar z-fighting.
- Sculta generates geometry and flat PBR base values; procedural stone/brick bump maps, volumetric flames, fog, and selective bloom remain in Three.js (`src/game/materials.ts`, `src/game/cathedral.ts`).

## 4. Recommended Next Architectural Tasks (Phase 4)

1. Design full gothic nave bay, ribbed vault, and apse prototypes in `prototype/sculta/scripts/` using the provisional triangle/instancing budgets in `SCULTA_ASSET_GUIDE.md`.
2. Map Sculta material names (`cathedral_stone`, `royal_gold`, `dark_iron`, `stained_glass`) to Three.js `cathedral.ts` procedural/bump materials on GLB load.
3. Validate full cathedral assembly draw calls (`<= 300`) and GPU frame time (`<= 16.5 ms` at 85% High on Intel Iris Xe) before replacing `public/assets/models/environment/*.glb`.
