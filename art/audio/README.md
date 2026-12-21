# Game sounds

Two offline scripts make the sounds in `assets/audio/`. Neither is part of the
app build. Both need NumPy and ffmpeg, and both give the same files every time.

- `build_sounds.py --set b --out <folder>` makes a complete set. The app uses
  ten of its sounds: button, selection, placement, the four clears, star, new
  best and game over.
- `takes.py --out <folder>` makes the other nine, from real recordings: the
  takes the owner chose by listening on 2026-12-18.

`assets/licenses/AUDIO_LICENSES.md` records where each shipped file came from.

The scripts check length, peak level and leading silence. They cannot tell
whether a sound is pleasant: that needs a person.

## Sources for `build_sounds.py`

| File                    | Creator           | Pack                   | Licence       |
| ----------------------- | ----------------- | ---------------------- | ------------- |
| `sources/*.ogg`         | Kenney            | Interface Sounds (1.0) | CC0 1.0       |
| `sources/project-*.wav` | BlastDown project | Earlier game sounds    | CC0 1.0 / own |

Kenney's pack: https://kenney.nl/assets/interface-sounds. Its licence text is in
`sources/KENNEY-LICENSE.txt`.

## Recordings for `takes.py`

`recordings/` holds only what the nine chosen takes use. WAV originals are kept
as FLAC, which loses nothing; the other files are unchanged. All are CC0 1.0, as
shown on the page each came from, read on 2026-12-18.

| Folder in `recordings/`    | Creator           | Source                                                                            |
| -------------------------- | ----------------- | --------------------------------------------------------------------------------- |
| `vcsl/`                    | Versilian Studios | Versilian Community Sample Library, https://github.com/sgossner/VCSL              |
| `one/freeze.flac`          | artisticdude      | "Freeze Spell", https://opengameart.org/content/freeze-spell-0                    |
| `one/garden_shears_02.mp3` | sinny             | "various scissors", https://opengameart.org/content/various-scissors              |
| `x/icespells/`             | bart              | "Ice spells", https://opengameart.org/content/ice-spells                          |
| `x/IceShatters_0/`         | IgnasD            | "Ice breaking/shattering", https://opengameart.org/content/ice-breakingshattering |
| `x/sfx_100_v2/`            | rubberduck        | "100 CC0 SFX #2", https://opengameart.org/content/100-cc0-sfx-2                   |
| `x/80-CC0-RPG-SFX_0/`      | rubberduck        | "80 CC0 RPG SFX", https://opengameart.org/content/80-cc0-rpg-sfx                  |

From VCSL: vibraphone with soft mallets (`vibes_*`), concert harp (`harp_*`),
bass drum (`drum_*`) and woodblock (`wood_click_mp`). Some were cut short when
downloaded; the scripts use only their first second or two.

`takes.py --all` also builds the takes the owner did not choose. Those need
fourteen more files from the same places, in the same folders: VCSL vibraphone
`C5`, `E3` and `E5` and bass drum `pp1`; `garden_shears_01` and
`hair_scissors_02` from "various scissors"; `coldsnap` from "Ice spells";
`LedasLuzta`, `LedasLuzta33` and `LedasLuzta4` from "Ice breaking/shattering";
`sfx100v2_wood_hit_02` from "100 CC0 SFX #2"; and `slam_02`, `slam_03` and
`wooden_01` from "100 CC0 SFX" (https://opengameart.org/content/100-cc0-sfx,
rubberduck), as `x/100-CC0-SFX_0/`.

## Music

`assets/audio/music-loop.m4a` is "Cozy Puzzle In-Game 1" by MintoDog (CC0 1.0),
https://opengameart.org/content/cozy-puzzle-in-game-1, chosen by the owner on
2026-10-22. From the original `.ogg`:

    ffmpeg -i cozy_puzzle_in-game_1_bpm118.ogg -map_metadata -1 -af volume=-11dB \
      -c:a aac -b:a 96k -ar 44100 -ac 2 -movflags +faststart music-loop.m4a
