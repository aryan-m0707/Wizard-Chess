# Sculta Setup & Configuration Guide

- **Package:** `sculta-3d` (npm WASM build, zero Rust/Cargo compilation required)
- **Pinned Version:** `0.4.7`
- **Upstream License:** `GPL-3.0-or-later` (used strictly as a **development-time** asset generator; never bundled into `src/` or `dist/`).
- **Default Modeling Unit:** Metres (`m`), Z-up in `Sculta-Pipe` (automatically converted to Y-up metres on `.glb` export).
- **Prerequisites:** Node.js `>= 18.0.0` (verified on Windows `v25.8.1`).

## 1. Antigravity MCP Configuration (Windows)

Backup created at `C:\Users\Palash\.gemini\antigravity\mcp_config.json.bak-pre-sculta`.

Merged entry in `C:\Users\Palash\.gemini\antigravity\mcp_config.json` (preserving existing servers):

```json
"sculta": {
  "command": "npx.cmd",
  "args": ["-y", "-p", "sculta-3d@0.4.7", "sculta-mcp"]
}
```

> **Note:** Antigravity reads `mcp_config.json` on startup. Reload/restart Antigravity to expose `sculta` (`eval`, `inspect`, `tx`, `export`) as native MCP tools.

## 2. Official Agent Skill

Installed at `.agents/skills/sculta/SKILL.md` from `https://raw.githubusercontent.com/wrong-nebula/sculta/main/SKILL.md`.

## 3. CLI Fallback (No MCP Required)

Works identically in any shell or CI/agent environment:

```powershell
# Print version & language reference
npx -y sculta-3d@0.4.7 --version
npx -y sculta-3d@0.4.7 spec

# Evaluate, lint, and export GLB + quad PNG + SVG blueprint
Get-Content prototype\sculta\scripts\gothic_arch.sculta -Raw | npx -y sculta-3d@0.4.7 eval --strict --scene --out out.glb --render preview.png --draw blueprint.svg
```
