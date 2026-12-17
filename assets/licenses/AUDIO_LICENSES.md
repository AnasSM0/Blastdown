# Audio Licenses

Every file in `assets/audio/` is recorded here before use. The B-09 production
candidates are deterministic original works emitted by
`scripts/generate-audio-assets.cjs`; they contain no third-party samples. The
BlastDown project dedicates those files under CC0 1.0 and also retains them as
project-owned assets. Commercial use is permitted and attribution is not
required.

The earlier Phase 4B clips were audited before replacement. `revive.wav` was the
only legacy placeholder: Revive is outside V1 scope and the file had no semantic
feedback mapping. P-01 removed it from the asset tree on 2026-09-11; its row is
retained below as provenance for the deleted project-authored file.

| File                | Source/provider                          | Creator           | License                 | Commercial use | Attribution | Acquisition date | Modifications                                              | Status/use                                                 |
| ------------------- | ---------------------------------------- | ----------------- | ----------------------- | -------------- | ----------- | ---------------- | ---------------------------------------------------------- | ---------------------------------------------------------- |
| `button.wav`        | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; UI tap                               |
| `selection.wav`     | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; piece pickup                         |
| `placement.wav`     | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; valid placement                      |
| `invalid.wav`       | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; invalid/reward failure               |
| `lineClear.wav`     | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; single clear                         |
| `clearDouble.wav`   | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; double clear                         |
| `clearTriple.wav`   | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; triple clear                         |
| `clearOverload.wav` | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; four-plus clear                      |
| `timer2.wav`        | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; timer warning 2                      |
| `timer1.wav`        | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; timer warning 1                      |
| `defuse.wav`        | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; natural defuse                       |
| `clutch.wav`        | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; clutch defuse                        |
| `defusePowerUp.wav` | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; rewarded Defuse                      |
| `freeze.wav`        | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; rewarded Freeze                      |
| `explosion.wav`     | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; explosion                            |
| `rubbleClear.wav`   | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; rubble clear                         |
| `gameOver.wav`      | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; game over                            |
| `newBest.wav`       | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Production candidate; new best                             |
| `star.wav`          | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, normalized, silence-trimmed, PCM encoded      | Copy of `newBest.wav` until the owner chooses sounds; star |
| `music-loop.wav`    | BlastDown deterministic synthesis script | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-09-09       | Synthesized, seam-smoothed, normalized, stereo PCM encoded | Production candidate; 100 BPM eight-bar gameplay loop      |
| `revive.wav`        | BlastDown Phase 4B synthesis             | BlastDown project | CC0 1.0 / project-owned | Yes            | None        | 2026-07-20       | Original placeholder, no B-09 processing                   | Removed by P-01 on 2026-09-11; excluded V1 feature         |
