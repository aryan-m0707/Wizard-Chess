---
name: game-audio-design
description: Web Audio synthesizer gain bus architecture with Master, Music/Drone, Combat SFX, Ambient Torch, and Mute controls for WizardAudio.
---

# Game Audio Design (`WizardAudio`)

## Audio Bus Architecture
Route all procedural Web Audio nodes through dedicated `GainNode` buses into a master `GainNode`:
- **Master Bus (`masterGain`)**: Overall output level (`0.0–1.0`) and instant Mute toggle.
- **Music Bus (`musicGain`)**: Subtle gothic dark-fantasy harmonic ambient pad / cathedral drone (started gracefully on first user gesture when volume > 0, zero CPU overhead when muted/zeroed).
- **Combat SFX Bus (`sfxGain`)**: Piece selection, stone footsteps, sword draws, dual slashes, arcane beams, shatters, check horns, and victory/defeat chimes.
- **Ambient Bus (`ambientGain`)**: Subtle low-pass filtered hearth/brazier crackle & chamber air bed.
- Persist audio preferences in `localStorage` (`wizards_chess_audio_v1`) and expose clean setters (`setMasterVolume`, `setMusicVolume`, `setSfxVolume`, `setAmbientVolume`, `setMuted`).
