# Phase 5C.1 audio master plan

Create a focused listening environment for a long chess game. The four halls share restrained orchestral color and the tactile sound of enchanted stone. The six attacks keep separate signatures. Use a coherent motif vocabulary across the music and let position, texture and the release-to-impact interval differentiate the captures.

Visual checkpoint `f60e744`, with the Phase 5B visuals approved for audio direction. This package contains planning, prompts and timing references. External generation is at the manual approval checkpoint. The reported vertical drag issue is pending for a later implementation phase.

| Hall | Music | Environmental cue | Proposed short room return for SFX |
|---|---|---|---|
| Royal Forbidden Cathedral | The Gilded Vigil | Gilt ribs, blue clerestory, warm firelight and a formal processional court | Warm stone, 22–35 ms predelay, 0.7–1.05 s filtered tail |
| Celestial Sanctum | The Meridian Accord | Rotating armillary, deep-blue celestial backdrop, gold trim and light through glass | Clear spacious reflection, 28–45 ms, 0.75–1.2 s diffuse tail |
| Forgotten Wizard’s Chamber | The Oath in Amethyst | Violet reliquaries, darker vault and compact torch accents | Close dark stone, 12–24 ms, 0.4–0.65 s damped tail |
| Legacy Cathedral | The Old Court’s Measure | Traditional stone, tall extended nave and original fire clocks | Warm broad stone, 22–36 ms, 0.65–0.95 s tail |

The room targets are creative starting points. Keep the source dry so the game can control the acoustic context. Roll bass out of the reverb return below roughly 150 Hz. Listen to repetitive clicks, short Bishop bolts and clock cues through the chosen tails. Use shorter sends for UI and Stormbolt, more diffuse sends on King and Queen decay, and minimal distinct echoes. Keep the low impact centered. Pan small weapon and spell details by camera projection rather than hard-panning by team. Mono compatibility matters for phone speakers.

## Music, combat and interaction

- Music should build quiet resolve over several minutes. Keep repeated phrases and dynamic peaks modest. Establish loops with bar-aligned stems, compatible harmony on the two sides of the seam and matching orchestral noise floors. Keep room for the 1–4 kHz attention band used by board sounds and check.
- Keep transients readable at modest playback volume. A Queen or King impact may carry a firm 55–110 Hz body with a short 2–5 kHz edge. Bishop uses a dry upper-mid snap and a much smaller low end. Give Knight a compact landing and Rook the broadest structural weight. Pawn’s forward edge is metallic and quick, with the second bite more substantial.
- Routine sounds carry information with shorter tails and less spectral weight. Reserve surprise, bell brightness and the widest stereo returns for rare events. Keep the production warning gentle if selected later, and put repeated placements behind the score.
- Use match music gain and ambience gain independently from combat and UI. Current Web Audio graph already has music, SFX and ambience feeding the master, a combat duck, persisted settings and a user-gesture unlock. The current score and existing sampled/procedural fallbacks are the baseline for loudness comparisons. [Audio implementation](src/game/audio.ts)

## Preparation and alignment

1. Obtain the source files through the approved Suno and ElevenLabs generation steps. Export 48 kHz PCM masters, stereo for music and centered for positional effects. Keep original outputs and trim edit masters separately.
2. Retain headroom. As audition starting points, aim around −20 to −17 LUFS-I for complete music cues, with about −2 dBTP headroom. Level brief transients by ear and peak rather than relying on integrated loudness over a half-second. Route combined layers through one metered combat mix so overlaps remain clean.
3. Locate the first audible transient in the waveform. Trim padding and label the native peak offset. Schedule it on its marker, using preroll only where it fits before the marker, then align the transient to frame playback. For a fast capture, fit only the stretchable travel or sustain. Preserve sharp hits as clips with independently triggered transients.
4. Bind sound from the same capture clock used by the scene. For multiple phases crossed on one stalled frame, prioritize the visible contact and drop stale anticipations. Cancel queued voices on skip, restart or interruption, and keep a guard against the same event firing twice. Current defeat and settle handling already distinguish cancellation from a normal recovery.
5. Compare actual moves and Showcase at normal and fast pace across both teams. Include Pawn en passant, adjacent/maximum Bishop and Queen, longest Rook, and rapid input after skip. Check stereo, phone mono, mute, reduced motion and repeated loop seams. Confirm audible separation at first and second Pawns and Queen release/arrival at a modest mix level.

## Review package

- Four instrumental orchestral cues with timestamped creative briefs and separate concise prompts. [Suno background music prompts](SUNO_BACKGROUND_MUSIC_PROMPTS.md)
- Twelve observed Showcase traces, exact events, legal lane examples and per-piece intensity/frequency curves. [Timeline analysis](COMBAT_AUDIO_TIMELINES.md) · [JSON manifest](audio_timing_manifest.json)
- Six complete concept prompts and 23 proposed synchronized sources, counting three shared combat sources. [ElevenLabs attack prompts](ELEVENLABS_ATTACK_PROMPTS.md)
- Board, menu, result and optional warning directions. [Gameplay sound prompts](GAMEPLAY_SOUND_PROMPTS.md)
- 39 unique files in the full layered plan, about 17 min 32.37 sec of target material before edits. [Prioritized asset checklist](AUDIO_ASSET_CHECKLIST.md)
