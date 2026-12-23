# Wizard’s Chess 3D · Phase 12A

This is an experimental local two-player match. A single Android phone shows the board to both players. The AR match lasts until you exit, and your regular game stays separate. The preview serves the built game only. There is no room server in the standalone package.

## Quick phone test over USB

1. On the laptop, extract the preview completely and double-click **Start-AR.cmd**. Leave that window open. You need Node.js on the laptop. From a source checkout, use `npm ci`, `npm run build`, then `node scripts/preview-ar.mjs`.
2. Use a data cable to connect an ARCore-supported phone to your own laptop. Enable Android developer options and USB debugging, unlock the phone and authorize this computer.
3. In desktop Chrome, open `chrome://inspect/#devices`. Enable **Discover USB devices**. Open **Port forwarding**, enter **4185** and **127.0.0.1:4185**, enable forwarding and select **Done**.
4. In Chrome on the phone, open **http://localhost:4185**. Chrome treats localhost as a secure context. A plain HTTP LAN IP does not qualify.
5. Choose **Play in AR → Start AR**. Allow the requested permissions. After testing, stop the server with Ctrl+C, remove forwarding, and disable USB debugging if no longer needed.

## HTTPS over a trusted LAN

Use an existing TLS certificate with the laptop's LAN IP in its subject alternative names and a chain trusted by the phone. Keep the certificate and private key outside the served dist folder. For example, replace the IP and paths below with yours.

```powershell
node scripts/preview-ar.mjs 192.168.1.20 "C:\certs\fullchain.pem" "C:\certs\private.key"
```

On the same private Wi-Fi, open https://192.168.1.20:4185 on the phone. Stop if Chrome shows a certificate warning. Use USB if you do not have a trusted certificate. This preview has no login gate, so keep it off public networks. No production deployment is needed.

## Physical acceptance checks

- Start on a clear, well-lit, textured table. Move the phone slowly until the gold ring appears. Center it and tap once. The default board is 48 cm wide including the frame. Surface detection does not guarantee space for the corners.
- Walk around the table and return to your starting point. Check for sliding, jumping, scale changes, depth issues and readability. This uses a fixed local pose during the session, without persistent anchors or real-world occlusion.
- Select **Adjust board**. Test size, rotation and repositioning. Repositioning aligns White toward the phone again. Turns and moves should persist.
- Tap e2 then e4, d7 then d5, e4 then d5. Verify legal rings, the capture, and Black to move. Test both near and distant ranks. Try an illegal move. Check each promotion option in separate games.
- Look away, cover the camera briefly, then resume. Input should pause when tracking is unavailable. A reference-space reset should ask for placement again.
- Test permission denial, normal exit, system exit, re-entry and reopening regular Classic and Manhwa games. Check for growing memory, device heat and frame drops over multiple matches.
- Record phone model, Android version, Chrome version, placement success, visible drift and any missed taps. Never count the simulated test as a hardware pass.

## Compatibility and follow-up

Android Chrome requires a supported ARCore device and enabled Google Play Services for AR. The exact phone variant matters. The app checks immersive AR at runtime and requests hit testing, local space and DOM Overlay for the controls. Unsupported browsers including iPhone Safari should offer a return to the menu. No camera-overlay substitute is used.

The AR scene reuses the cached models and game materials, skips arena rendering, uses a simple contact shadow and runs without the main post-processing chain. The normal game still loads its initial menu arena. Keep Phase 12B on hold until a real phone passes placement, tap accuracy, exit and repeat-session checks.

- https://developers.google.com/ar/develop/webxr/requirements
- https://developers.google.com/ar/devices
- https://developer.chrome.com/docs/devtools/remote-debugging/local-server
- https://caniuse.com/webxr

## Repeat validation from source

Run `npm run build` and `node --test scripts/test-*.mjs`. For the simulated browser check, run `npm run preview -- --host 127.0.0.1 --port 4185`, then `python scripts/test-ar-browser.py` in another terminal with Python Playwright and Chromium installed. Set CHROMIUM_PATH to a local Chromium executable if needed. The fixture supplies poses only inside that test process.
