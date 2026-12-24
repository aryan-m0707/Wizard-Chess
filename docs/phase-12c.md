# Phase 12C wireless test

Use the experiment/phase-12c-ar-integration checkout. These steps supersede the Phase 12B instructions that say exiting AR ends the local game.

1. Stop any older preview on 4185. Run `npm run build` if the checkout changed, then `.\Start-AR.cmd` in the project folder. For Friends matches also run `npm run rooms` in another terminal. Keep the servers running.
2. On Android 11 or later, connect to the same private Wi-Fi as the laptop. Enable Wireless debugging under Developer options.
3. Run the helper in PowerShell. Adjust the ADB path if needed. Omit `-Rooms` for local play only.

```powershell
.\scripts\wireless-ar.ps1 -Adb '..\platform-tools-latest-windows\platform-tools\adb.exe' -Rooms
```

4. For first pairing, use the IP and port under **Pair device with pairing code** and enter the code locally. For connection use the separate IP and port on the main Wireless debugging screen.
5. Open **http://127.0.0.1:4185** in Android Chrome. Use the same address on the laptop for Friends. No LAN certificate or deployment is needed.
6. Start a game. Use the gold cube on the toolbar to select **Classic**, **Manhwa** or **AR**. Tap **Start AR**, allow spatial tracking, scan a textured flat surface, tap the gold ring, then **Lock board**. **Exit AR** returns to the previous arena. If permission is denied, use **Back** to continue.
7. Disable Wireless debugging after testing and stop the local servers with Ctrl+C.

## What to check on the phone

- Play e4 and d5 in the arena. Capture exd5 in AR and exit during the attack. Check for a single captured pawn, correct turn, no replay and a working undo. Switch again, try adjustment and briefly interrupt tracking.
- Play Black against Stockfish with a clock and increment. Enter or exit while it thinks. Expect one reply per engine turn. Local clocks pause during setup, tracking loss, adjustment and animation.
- Join a Friends match from a second device. Move on one side while the other scans or loses tracking. Compare the positions after reconnecting. Server clocks continue. Try AR on both phones if available.
- Check tracking stability, hit accuracy, sound timing, heat and performance over repeated sessions. Poses and speech in automated browser checks are simulated.

## Repeat the regression checks

Run `node --test scripts/test-*.mjs` and `npm run build`. With the preview running on 4185, run `python scripts/test-ar-browser.py` with Playwright and Chromium installed. Set `CHROMIUM_PATH` for an alternate Chromium executable. Repeat with `$env:AR_TRANSITIONS='1'` for special moves and repeated returns, then remove that variable. Run again with `$env:AR_ROOM_TEST='1'` and the local rooms server for the two-client test.
