# V2 Stage 2 Lettering ("Candy") Implementation Plan

> **For agentic workers:** this is Task 8 of
> `docs/superpowers/plans/2026-12-20-v2-stage-2-play-fixes.md`. Same rules:
> test first, whole suite green before each commit, rulings in the ledger.

**Goal:** replace the office-style lettering with the "Candy" set the owner
picked on 2026-12-20: Lilita One for everything that shouts, Nunito for
everything that explains.

**Why:** the owner said the current lettering "looks too bland", "too formal,
too corporate" and lacks juice for a block game. The big effect words already
use Lilita One, so the whole game now speaks in one voice.

**Reference:** `.local/tmp/v2s2/typography/index.html`, the `.t1` rules
(column "A · Candy"). The mock phone is 284 points wide; multiply its sizes by
about 1.25 for a 360-point screen.

## Global constraints

- The owner's pick covers downloading this set's free font files. Install with
  `npx expo install @expo-google-fonts/lilita-one @expo-google-fonts/nunito`
  and nothing else. Both are SIL Open Font License 1.1.
- Import single faces, never the package barrels (see the comment at the top
  of `src/ui/fonts.ts`): `LilitaOne_400Regular`, `Nunito_700Bold`,
  `Nunito_800ExtraBold`.
- The faces must also be built into the Android app, the way the current ones
  are (`expo-font` entry in `app.config.ts`), so the first screen never shows
  the system face.
- Remove Geist and JetBrains Mono from the loader, `app.config.ts` and
  `package.json` once nothing uses them, so the app does not carry unused
  fonts.
- Record both faces in `assets/licenses/` beside the existing font entries,
  with source, author and licence. Update the typography table in
  `docs/STYLE_GUIDE.md`.
- No balance, rule or layout-logic change. Colours stay as Task 4b set them.

## Roles

| Role                                                              | Face       | Weight | Notes                                                |
| ----------------------------------------------------------------- | ---------- | ------ | ---------------------------------------------------- |
| Score, best, results numbers, goal target, fuse numbers on blocks | Lilita One | 400    | Score about 44 on a 360-point screen, line height 48 |
| Screen and panel titles (PAUSED, NEW BEST!, GAME OVER, tutorial)  | Lilita One | 400    | Letter spacing 0.5                                   |
| Button labels, power-up names (FREEZE, DEFUSE, UNDO)              | Lilita One | 400    | Letter spacing 0.6                                   |
| Praise words in the older effects path (`PraiseOverlay`)          | Lilita One | 400    | Matches the candy stage                              |
| Small capital labels (BEST, "3 LEFT", switch labels, captions)    | Nunito     | 800    | One point larger than today, letter spacing about 1  |
| Body text, hints, dialog messages                                 | Nunito     | 700    | 16 / 24                                              |

Score, results score and titles get a solid drop shadow: colour `#1A2270`,
offset 0 / 3. Small text gets none.

## Traps

- **Weight.** Every style asks its face for `fontWeight` 400, Nunito
  included. Each loaded family is one file that already carries its weight
  (`Nunito_800ExtraBold` is drawn extra bold at 400). On Android, React Native
  (`ReactFontManager.kt`) looks for `<family>_bold.ttf` at weight 700 and up
  and falls back to the system face when that file is missing. The "Weight"
  column in the table above is the weight of the face, not the `fontWeight`
  to write. There are about 20 `fontWeight` uses in `src` and `app`: check
  each.
  _Corrected 2026-12-20: this trap first told Nunito styles to carry the
  weight of the face they name. Build 24 drew Nunito in the system face
  because of it; fixed in `e8c40ee`._
- **Shadow.** Android does not draw a text shadow with radius 0. Use a radius
  of 1.
- **Numbers.** Lilita One has no fixed-width digits, so `tabular-nums` does
  nothing. The score counts up while effects play: make sure the header does
  not shift sideways as digits change (the score is centred; give its box a
  steady width or check it on the emulator and say what you saw).
- **Large text.** Lilita One is wider than Geist. Everything must still fit at
  360x640 with font scale 1.3: three power-up buttons, the goal row, dialog
  buttons. Keep the existing `maxFontSizeMultiplier` limits.

## Task 8: Lettering

**Files:** `src/ui/theme.ts` (`fonts`, `typography`), `src/ui/fonts.ts`,
`app.config.ts`, `package.json`, every component with its own `fontFamily` or
`fontWeight`, `assets/licenses/`, `docs/STYLE_GUIDE.md`.

**Interfaces:** `fonts` gets role names: `display` (Lilita One), `body`
(Nunito 700), `label` (Nunito 800). Whether the old keys (`uiRegular`,
`uiSemiBold`, `mono*`) are renamed everywhere or kept as aliases is the
builder's call; ledger it.

- [ ] Write failing tests: the loader loads exactly the three new faces; every
      `typography` entry names a loaded face and a weight that face has; the
      score and title styles carry the shadow with radius above 0; no style in
      `typography` pairs Lilita One with a weight other than 400.
- [ ] Run them, see them fail.
- [ ] Install the two packages, change the loader, `app.config.ts`, tokens.
- [ ] Walk every `fontFamily` / `fontWeight` use outside `theme.ts` and move it
      to a role.
- [ ] Whole suite, type check, lint, prettier. Commit
      `feat(look): Candy lettering, Lilita One and Nunito`.
- [ ] Licence record and style guide. Commit with the above or as `docs:`.
- [ ] Emulator, normal and at 360x640 with font scale 1.3: home, game (during a
      clear, so the score counts), pause, results, settings, tutorial. Keep
      screenshots under `qa-evidence/V2-STAGE-2/play-fixes/`. No clipped or
      wrapped label, no system-face flash at launch.

**Done means:** no Geist or JetBrains Mono left in the app, the three faces
built into the Android app, suite green, screenshots taken, and the report
saying plainly anything that did not fit or could not be checked.
