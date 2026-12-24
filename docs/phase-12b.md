# Wizard’s Chess 3D · Phase 12B phone test

## Fastest path on your Redmi

1. Extract the full ZIP into a **new** folder. Stop the old preview with Ctrl+C. Double-click **Start-AR.cmd** and leave the window open. Node.js runs on the laptop. You can use the preview without importing Git.
2. Use your existing authorized USB data connection. In PowerShell in platform-tools, run `.\adb.exe reverse tcp:4185 tcp:4185`. If you already forward 4185 in Chrome DevTools, use that instead. Keep the cable connected for USB forwarding.
3. Open **http://127.0.0.1:4185** in Android Chrome. Your previous **http://localhost:4185** also works for local games. For room tests use 127.0.0.1 on both devices.
4. Choose **Play in AR**, set the opponent and clock, keep Auto initially and tap **Start AR**. Scan a lit, textured surface. Place the gold ring on a clear spot and tap. Allow spatial tracking. Only enable the microphone if you want voice.
5. Adjust the size and rotation. Tap **Lock board**. Verify you can still play and that Adjust board stays disabled. Unlock to move the board. A reference-space reset requires fresh placement.

## No USB cable

On Android 11+ with Wireless debugging, use the same private Wi-Fi for the phone and laptop. Keep Start-AR.cmd running. In Developer options turn on Wireless debugging, open **Pair device with pairing code** and use its IP and pairing port. In platform-tools, replace the examples below with the phone’s values.

```powershell
.\adb.exe pair 192.168.1.25:37121
# Enter the pairing code. Return to the main Wireless debugging page.
# Use the main IP address and port below. They can change on reconnect.
.\adb.exe connect 192.168.1.25:40823
.\adb.exe -s 192.168.1.25:40823 reverse tcp:4185 tcp:4185
```

Or run `.\scripts\wireless-ar.ps1 -Adb 'C:\platform-tools\adb.exe'` from the extracted folder if your PowerShell policy permits scripts. Add `-Rooms` for online testing. Open **http://127.0.0.1:4185**. You can unplug USB once wireless forwarding works. Keep Wi-Fi and the laptop preview running. Disable Wireless debugging when finished. See [Android’s ADB guide](https://developer.android.com/tools/adb).

## Separate HTTPS preview, no debugging

Use a certificate whose subject alternative names include your laptop LAN IP and whose issuer the phone already trusts. Keep the key outside the preview folder. From the extracted folder, replace the example IP and paths.

```powershell
node scripts/preview-ar.mjs 192.168.1.20 C:\certs\fullchain.pem C:\certs\private.key
```

Open **https://192.168.1.20:4185** on the same private Wi-Fi. Use username **ar** and the temporary password printed in the terminal. Restart to rotate it. Stop on certificate warnings. This static server serves only dist, with a login for every HTTPS request. Use USB or wireless ADB for rooms. Keep the preview on your private network, with no public port forwarding. No Cloudflare changes are required.

## Import the branch for development

Inside your existing Wizard-Chess Git checkout with Phase 11 commit 12a2a92, use the actual extracted path. The bundle includes Phase 12A and Phase 12B changes. Save any existing working edits before switching.

```powershell
git bundle verify "C:\Chess12B\Phase-12B.bundle"
git fetch "C:\Chess12B\Phase-12B.bundle" refs/heads/experiment/phase-12b-ar:refs/heads/experiment/phase-12b-ar
git switch experiment/phase-12b-ar
npm ci
npm run build
```

From source, `node scripts/preview-ar.mjs` runs the preview. Keep only one preview on port 4185.

## Friends match on two screens

1. In the source checkout after npm ci and build, run `npm run rooms` in a second terminal. Keep the preview running. This uses the local Worker. The ZIP's static preview alone cannot host rooms.
2. Forward a second port using `.\adb.exe reverse tcp:8787 tcp:8787` for USB. For wireless, include `-s IP:DEBUG_PORT` before reverse, as above.
3. On the phone and laptop open **http://127.0.0.1:4185**. Choose **Play with Friends**. Create on the phone, join by code on the laptop, enter names and ready both seats. Start with unlimited time.
4. Once play starts, tap **AR** on the phone's match toolbar. Leave the other player in regular mode. Test a capture, a disconnect/reconnect and a draw offer. Compare turns, clocks and board positions. Exit AR mid-game to return to the same match. Use the regular room controls for resignation and rematches. Server clocks continue during placement, animation and tracking loss. Online undo is disabled.

## Device checks

- In local play try **e2–e4, d7–d5, e4×d5**. Watch from the side and repeat after rotating and resizing. Check pawn blades, then use **Qd8×d5** for the queen. Check the victim disappears once, sound lands on impact and the view stays under your control.
- Tap **Mic off** to opt in. Chrome may process speech online. Say “Pawn E4”, “Pawn E5”, “Knight F3”. Try “Castle kingside” after clearing the path legally. Reply with the option number when asked. Tap the mic again to stop. Deny permission in a separate test and verify tap moves still work.
- Try **f3, e5, g4, Qh4** in a fresh local game for checkmate. Test undo. In an AI game you play White. Check a reply, undo the pair, then try another level. Local clocks pause while adjusting, tracking is unavailable, or moves animate. Exiting ends a local or AI game.
- Cover the camera briefly during an attack, return, then exit and re-enter several times. Check that audio and the mic stop, tracking recovers, and Classic and Manhwa still work. Compare Auto and Low over 10 minutes. Record model, browser, heat, stutter and perceived drift. No phone frame rate is guaranteed.

## Repeat the automated checks from source

Run `node --test scripts/test-*.mjs` and `npm run build`. With the preview on 4185, Python Playwright and Chromium installed, run `python scripts/test-ar-browser.py`. For the mixed-room regression also start the local Worker, then run `$env:AR_ROOM_TEST='1'` and repeat the Python command. Clear the flag afterwards with `Remove-Item Env:AR_ROOM_TEST`. These tests simulate XR poses and browser speech. They cannot verify physical placement or microphone quality.

## Phone feedback hotfix

- Select **Low** or **Auto** in AR effects. Auto requests a 0.65 XR framebuffer scale and Low requests 0.50 before the session begins. High keeps the native resolution. The actual result depends on the phone and XR runtime. Idle matrix uploads are throttled. All six attack choreographies are preserved.
- **On-device (recommended)** avoids the browser speech service. Tap the mic once to load the existing approximately 36 MB voice model, wait for **Tap to speak**, then tap again to grant microphone permission and enable hands-free chess commands. The model is loaded only on demand. If camera or mic permission interrupts tracking, allow tracking to recover and retry. Use Browser (Google voice) only if you explicitly want that service. Touch remains available.
- Test 600 Elo over at least three turns. The engine warms up when difficulty is selected. If a search stops returning results, the XR frame watchdog switches to a legal lightweight fallback and displays **Fallback AI**. That fallback is not a calibrated 600 Elo engine.
- Close the previous preview, extract this build into a fresh folder, launch Start-AR.cmd and keep the same ADB forwarding. If stale assets appear, reload Chrome.
- Test with mic disabled first and then enabled, and report which preset was selected, whether the board lags when idle or only during an attack, and whether the AI label remains AI 600 or switches to Fallback AI.
