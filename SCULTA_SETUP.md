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

## 4. Codex MCP on Windows (Phase 3B)

Codex CLI 0.172.0 reported the existing entry below as enabled over stdio in `%USERPROFILE%\.codex\config.toml`. Phase 3B reused it as-is. Before adding or changing this entry on another machine, back up the existing `config.toml` and preserve its other server entries. Verify registration with `codex mcp get sculta`. [Codex MCP configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

```toml
[mcp_servers.sculta]
command = "npx.cmd"
args = ["-y", "-p", "sculta-3d@0.4.7", "sculta-mcp"]
```

Codex discovered the existing repo-scoped [Sculta skill](.agents/skills/sculta/SKILL.md) when opened from the Chess workspace. The current Codex chat already exposes Sculta, so it needed no restart. After a future configuration change, restart the desktop app or relaunch the CLI before opening a Chess session and checking for Sculta. [Codex skill discovery](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills)

The Codex smoke test at project checkpoint `6bfcdd0` used `tx` to save the session, `eval` to build a strict 1 × 2 × 3 m box, `inspect` to confirm `WT=ok NM=0 B=0`, and `export` to write a one-mesh GLB 2.0 (1,480 bytes). A `tx` rollback restored the starting scene. The cached CLI independently reported version `0.4.7` and exported the same watertight box as a one-mesh GLB 2.0 (1,616 bytes). Both test files were written outside the repository.

If MCP is unavailable, this verified PowerShell fallback runs the existing package directly, with no install or registry lookup. The cache subdirectory shown is specific to this Windows host.

```powershell
$scultaCli = Join-Path $env:LOCALAPPDATA 'npm-cache\_npx\3f9c04760337c47f\node_modules\sculta-3d\bin\sculta.mjs'
node $scultaCli --version
'smoke = box(1, 2, 3, z0=0)' | node $scultaCli eval --strict --scene --out (Join-Path $env:TEMP 'sculta-cli-smoke.glb')
```
