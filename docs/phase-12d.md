# Phase 12D · Redmi 11T test card

**Ready for physical-device testing.** No authorized Android device was listed by ADB. Use the local build from `perf/phase-12d-ar-stability`. No beta access is needed.

## Connect once

Use the same private Wi-Fi. Keep the laptop awake. When the preview and rooms server are already listening, skip startup. For a fresh session run `.\Start-AR.cmd` and, for Friends, `npm run rooms` in separate terminals in the project directory. Run `npm run build` first only if the checkout changed or dist is missing.

Enable Wireless debugging in Android Developer options. From the project folder run

```powershell
.\scripts\wireless-ar.ps1 -Adb '..\platform-tools-latest-windows\platform-tools\adb.exe' -Rooms
```

For a new pairing, use **Pair device with pairing code** and enter the code locally. Connect using the separate address and port on the main Wireless debugging screen. Skip pairing on subsequent connections. For USB instead, authorize the computer, then run these commands with the same ADB executable.

```powershell
$adb = '..\platform-tools-latest-windows\platform-tools\adb.exe'
& $adb -d reverse tcp:4185 tcp:4185
& $adb -d reverse tcp:8787 tcp:8787
```

Open [the local game](http://127.0.0.1:4185) in Android Chrome. Use the same URL on the laptop for Friends. In Graphics settings, optionally enable **Developer Performance Overlay** before entering AR. It shows XR frame cadence, P95 interval, tier, draws, tracking, last estimated offline command latency and last AI search. A dash means no timing is available. Timing excludes cold voice model loading. Leave the servers running for repeated sessions.

## Ten minutes after connection

| Time | Action | Pass condition |
| --- | --- | --- |
| 0–2 min | Start a timed Classic local game. Play e4 d5. Choose AR with the toolbar cube. Scan a textured flat table, tap the ring, resize, rotate and lock. | Stable horizontal placement. Lock bars adjustments and allows piece selection. No movement from touching controls. |
| 2–4 min | Play exd5. Check impact and sound. Exit during an attack, return through Manhwa, unlock and reposition. Briefly background Chrome. | One capture, correct clock and turn, no replay. After tracking loss the board recovers or prompts for deliberate replacement. The arena and style return intact. |
| 4–6 min | New local game. Choose on-device voice. Tap mic to load and tap again when ready. Say “Pawn E4”, “E five”, “Knight F3” on successive turns. Try “cancel”, an illegal move and a short B/D command. Disable the mic. | Record initial readiness separately from warm responses. No wrong move, duplicate or game-audio trigger. Use “Bravo” or “Delta” for unclear files. Touch still works and the mic indicator clears. |
| 6–8 min | Start Stockfish 600 with increment. Move, change views while it thinks, undo, then move again. | Exactly one reply each eligible turn. Clocks pause during local placement. Record any fallback, retry, delay or stale move. |
| 8–10 min | Join a timed Friends room with the laptop. Move from the laptop while the phone scans. Briefly interrupt the connection, restore it and compare both positions. | Same room, turn, captures and clocks after recovery. Server time continues. If Wi-Fi drops, reconnect ADB and restore forwarding. |

**Optional sustained run** — Play a full 20–30 minute game with voice and Auto quality. Compare idle and capture FPS, P95, tier, input delay, battery percentage and heat at the start and every five minutes. Repeat with Low if it falls below 30 FPS. Check all six attack sounds, scale and alignment at 28, 48 and 88 cm. Stop on a temperature warning. Disable diagnostics and Wireless debugging afterward. Stop manually launched servers with Ctrl+C.

## Desktop evidence and limits

- Edge on Iris Xe used real WebGL and synthetic XR poses. Before/after median idle frame time stayed 16.7 ms with 30 draws and 292,058 triangles. Idle GPU time was 3.07 → 2.54 ms, CPU submission 1.4 → 1.8 ms. Capture GPU time was 3.20 → 1.74 ms, frame P95 16.9 → 16.8 ms. Driver load varies. These runs do not measure camera compositing, phone tracking, battery or thermal throttling.
- Ten simulated returns had one worker, 272 listeners and 14.0–14.6 MiB post-GC JS heap. Last nine had 85 geometries, 85 textures and 89 programs. Context loss, restoration and re-entry passed. Fixed local placement avoids continual re-anchoring. Device drift and experimental anchors remain unverified.
- Real Stockfish completed 20 plies at each of 600, 1400 and 2200, plus a live 20-ply 600 match crossing views. Tested cancellation, promotion, silent worker, restart and retry. The existing deterministic fallback is labelled and has no calibrated Elo.
- Transcript interpretation passed all 351 cases including 12 clarifications and 142 rejections. The separate actual Vosk replays used existing synthetic speech. A conservative final pass on the opening set reduced median clip-end latency from 811 to 436 ms. Direct correct moves went from 29 to 25 of 30, with five clarifications. The second set had 17 direct, nine clarifications and four misses. Neither final run executed a wrong move or acted on the ten noncommands. Results vary across runs.
- Estimated speech-end to execution for direct moves was 442/484 ms median/P95 on the opening set and 471/685 ms on the second set. Speech end uses the last above-threshold sample. Cold model initialization took 2.38 and 2.21 seconds. Median simulated input readiness was 33 ms, silence gate 320 ms and decoder finalization 95 and 124 ms. Real room noise, Android microphone startup, echo and live accents remain untested.

## Repeat locally

Run `node --test scripts/test-*.mjs`, `npx tsc --noEmit` and `npm run build`. With preview on 4185 and local rooms on 8787, use Python Playwright and Edge for `scripts/test-ar-browser.py`. Repeat with `AR_TRANSITIONS=1` and `AR_ROOM_TEST=1` separately, clearing each environment variable afterward. Set `CHROMIUM_PATH` to the local browser executable as needed. See `scripts/profile-ar.py`, `scripts/test-stockfish-browser.py` (Vite on 5173), `scripts/test-ar-voice-model.py`, `scripts/test-room-wire.py` and `scripts/bench-voice.py` for targeted checks. Keep speech fixtures outside the repository.
