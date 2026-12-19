# Gameplay sound prompts

Use one block per generation. Rows marked Reuse are editing instructions for existing proposed source assets. Their text blocks are optional alternatives if the reused take cannot produce a clean result. The plan counts only unique source files. Duration is a generation setting. Most UI sounds should edit down to 70–250 ms after generation.

## Selection

**Essential** · `ui_stone_select.wav` · 0.50 s generation target.

On accepted player selection. Reuse a shorter, quieter variant for button hover and press. Avoid duplicate confirm when opening a menu.

```text
One small polished-stone tick with a faint bright rim, short and dry, relaxed enough for frequent selections. No background music, speech or ambient bed.
```

## Pickup

**Reuse** · 0.50 s generation target.

Use a quieter stone selection transient at confirmed drag start. Use the isolated prompt only if the source does not cut cleanly.

```text
A tiny light carved-stone lift with a muted tap and close dry air, no sustained slide. No background music, speech or ambient bed.
```

## Placement

**Essential** · `board_piece_set.wav` · 0.50 s generation target.

On completed normal placement. Reuse for the two castling placements and quiet post-capture settling if needed.

```text
One carved chess base seated firmly on a stone tile. Low-mid contact with a tiny ceramic tick and short smooth decay. No background music, speech or ambient bed.
```

## Invalid movement

**Enhancement** · `ui_invalid.wav` · 0.50 s generation target.

Only on rejected intentional move. Keep the synth fallback or silence until a new cue is approved.

```text
One muted dry low pluck descending softly, tiny click at the front, reassuring and unobtrusive, no alarm or harsh buzzer. No background music, speech or ambient bed.
```

## Castling

**Reuse** · 0.50 s generation target.

Reuse two placement instances on each rig’s completion, King then Rook. Keep the exact interval tied to actual movement.

```text
Two weight-balanced chess-piece seats on stone, one lighter and one heavier in sequence, precise and quiet. No background music, speech or ambient bed.
```

## Promotion

**Enhancement** · `ui_promotion.wav` · 0.80 s generation target.

On committed promoted-rig transformation and flash, after the capture/move. Use the current procedural feedback where appropriate.

```text
Small ascending prism shimmer folding into one warm stable harmonic. Clear confirmation with a compact crystalline tail. No background music, speech or ambient bed.
```

## Check

**Essential** · `ui_check.wav` · 0.65 s generation target.

On confirmed check. Reuse a lower, shorter filtered variant for an optional clock warning.

```text
One restrained low horn and stone-glass alert with a crisp onset, gentle upper-mid rim and controlled decay. Cleanly audible at low volume. No background music, speech or ambient bed.
```

## Checkmate

**Reuse** · 0.65 s generation target.

Use the result sting at the final outcome. Optional single check-derived accent before the King cinematic. Avoid stacking both for fast or off mode.

```text
One resolved low royal signal with a clear dry front and a small downward harmonic interval. No background music, speech or ambient bed.
```

## King defeat

**Enhancement** · `king_sword_drop.wav` · 0.80 s generation target.

At sword contact in the separate ending. Also schedule king_statue_fall.wav on collapse. Use the procedural pair until both sounds are accepted.

```text
A heavy greatsword meets stone tile once, with one small rebound and a short scrape. Tight metallic clang and controlled ring. No background music, speech or ambient bed.
```

## King collapse

**Enhancement** · `king_statue_fall.wav` · 0.95 s generation target.

On the torso landing callback. Use shared floor pulse quietly if the raw clip needs weight.

```text
One massive carved statue rolls down onto stone with a blunt mineral thud, a few weighty chips and a short air-dust tail. No metal hit. No background music, speech or ambient bed.
```

## Victory

**Essential** · `result_victory.wav` · 1.70 s generation target.

At the existing ending-audio handoff. Once per match outcome.

```text
A restrained rising two-note royal game result sting on soft horn and warm glass, resolved and focused, with a short luminous decay. No background music, speech or ambient bed.
```

## Defeat

**Essential** · `result_defeat.wav` · 1.70 s generation target.

At existing ending-audio handoff. Match perceived level with victory.

```text
A resigned descending two-note royal game result sting, dusk-colored muted horn and soft mineral rim, dignified rather than ominous. No background music, speech or ambient bed.
```

## Draw

**Essential** · `result_draw.wav` · 1.35 s generation target.

At draw result. Neither fanfare nor loss sting.

```text
A quiet neutral open fifth from two glass and stone tones with equal weight and a smooth resolved tail. No background music, speech or ambient bed.
```

## Match initialization

**Enhancement** · `ui_match_start.wav` · 1.10 s generation target.

Play on confirmed match start, using existing menu/start events to avoid duplication.

```text
A quiet rising refined chamber bell and short stone harmonic, like a ceremonial first move invitation. Small and confident. No background music, speech or ambient bed.
```

## Menu opening

**Essential** · `ui_menu_motion.wav` · 0.55 s generation target.

Use forward for open. Derive close from the trimmed sweep or reverse its body and re-seat the terminal click.

```text
An elegant close dry brushed parchment-and-metal sweep that rises slightly and settles into a soft click. Short, subtle and clear. No background music, speech or ambient bed.
```

## Menu closing

**Reuse** · 0.55 s generation target.

Reuse ui_menu_motion.wav with the edit above.

```text
A brief soft downward sweep of parchment and brushed metal closing with a slight muted latch. No background music, speech or ambient bed.
```

## Button interactions

**Reuse** · 0.50 s generation target.

Reuse ui_stone_select.wav with quieter, shorter hover and firmer confirm. Keyboard focus shouldn't become a repeated sound loop.

```text
An unobtrusive short wooden and stone click with almost no tail, very light on hover and a little firmer on press. No background music, speech or ambient bed.
```

## Low-time warning

**Optional reuse** · 0.65 s generation target.

Reuse filtered ui_check.wav once per configured threshold, only for the relevant player. Keep off by default until reviewed.

```text
A short soft rounded bell tick with a clear midrange, calm but audible under quiet music. No background music, speech or ambient bed.
```

Set the routine UI and board mix below capture by default. Keep result stings on the current outcome event family and share the same interval palette. Reserve high frequencies for brief information cues. Handle cancelled drags quietly. The timed warning is a design option with no implied current trigger. Use its own cooldown if approved later.

[Combat cue timing](COMBAT_AUDIO_TIMELINES.md) · [Asset checklist](AUDIO_ASSET_CHECKLIST.md)
