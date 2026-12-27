# Google Play Store Assets — BlastDown 1.0.0

This checklist inventories repository assets only. It does not claim that a
Play Console asset has been uploaded or approved.

| Asset                                          | Play requirement / recommendation             | Repository file                                                                                                                                                                                          | Status                                                                                     |
| ---------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Play icon                                      | 512×512 PNG, no alpha                         | `assets/store/icon-512.png`, scaled from the approved picture `assets/store/source/icon-approved.png` by `scripts/make-icons.py`                                                                         | Approved by the owner on 2026-12-27                                                        |
| Feature graphic                                | 1024×500 JPG or PNG, no alpha                 | `assets/store/feature-graphic.png`, made by `scripts/make-store-pictures.py`                                                                                                                             | Approved by the owner on 2026-12-27                                                        |
| Screenshot 1, "Clear the fuse before it blows" | 1080×1920 PNG, no alpha, real game capture    | `assets/store/screenshot-1-fuse.png`, from build 34 on the emulator                                                                                                                                      | Approved by the owner on 2026-12-27                                                        |
| Screenshot 2, "Big clears, big points"         | 1080×1920 PNG, no alpha, real game capture    | `assets/store/screenshot-2-clear.png`, from build 34 on the emulator                                                                                                                                     | Approved by the owner on 2026-12-27                                                        |
| Screenshot 3, "A new puzzle every day"         | 1080×1920 PNG, no alpha, real game capture    | `assets/store/screenshot-3-daily.png`, from the owner's Home capture                                                                                                                                     | Waiting for the owner's capture                                                            |
| Screenshot 4, "Watch your streak grow"         | 1080×1920 PNG, no alpha, real game capture    | `assets/store/screenshot-4-progress.png`, from the owner's My Progress capture                                                                                                                           | Waiting for the owner's capture                                                            |
| Launcher and adaptive icon                     | Android launcher icon and adaptive layers     | `assets/icon.png` (the approved picture unchanged), `assets/android-icon-foreground.png`, `assets/android-icon-background.png` and `assets/android-icon-monochrome.png`, made by `scripts/make-icons.py` | Approved by the owner on 2026-12-27                                                        |
| Reminder icon                                  | White sign on transparency for the status bar | `assets/notification-icon.png`, made by `scripts/make-icons.py`                                                                                                                                          | In build 35; seen on the test phone only, the owner has not yet seen it in a real reminder |
| Splash branding                                | Branded production splash                     | `assets/splash-icon.png` and configured background are present                                                                                                                                           | **PASS** — inspect cold start on a physical phone before rollout                           |

## Screenshots

Each screenshot is a real capture, cropped (no status bar or navigation bar),
scaled and captioned by `scripts/make-store-pictures.py`; nothing in a capture
is drawn or edited. The raw captures are kept in
`qa-evidence/V2-BEFORE-TESTING/store/raw/`. The owner's captures for
screenshots 3 and 4 go in `.local/tmp/store-raw/` as `home.png` and
`progress.png`; running the script again then makes them.

Use consistent portrait crops, avoid system notifications or personal data,
and keep all claims faithful to what the uploaded AAB provides. The owner must
approve final marketing copy and artwork in Play Console.
