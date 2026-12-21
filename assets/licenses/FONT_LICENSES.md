# Font Licenses

BlastDown uses two typeface families, delivered as npm packages under
`@expo-google-fonts` (no font binaries are committed for the app text; the
candy stage keeps its own copy of Lilita One, see ART_LICENSES.md). Both are
licensed under the **SIL Open Font License 1.1 (OFL)**, which permits bundling
and redistribution in an app. Attribution is not required in the app UI, but
the copyright/OFL notice is retained here.

| Family     | Faces used              | Package                         | Source                                                       | Author                     | License     |
| ---------- | ----------------------- | ------------------------------- | ------------------------------------------------------------ | -------------------------- | ----------- |
| Lilita One | 400 Regular             | `@expo-google-fonts/lilita-one` | [Google Fonts](https://fonts.google.com/specimen/Lilita+One) | Juan Montoreano            | SIL OFL 1.1 |
| Nunito     | 700 Bold, 800 ExtraBold | `@expo-google-fonts/nunito`     | [Google Fonts](https://fonts.google.com/specimen/Nunito)     | The Nunito Project Authors | SIL OFL 1.1 |

- **Lilita One** — Copyright (c) 2011 Juan Montoreano, with Reserved Font
  Name Lilita. SIL OFL 1.1.
- **Nunito** — Copyright 2014 The Nunito Project Authors
  (https://github.com/googlefonts/nunito). SIL OFL 1.1.

Usage (docs/STYLE_GUIDE.md typography, "Candy" lettering, chosen 2026-12-20):

- Lilita One → numbers, titles, buttons, power-up names, praise words.
- Nunito → body text, hints, messages (700) and small capital labels (800).

Geist and JetBrains Mono were used before 2026-12-20 and are no longer shipped.

The full OFL text ships with each `@expo-google-fonts` package under
`node_modules/@expo-google-fonts/<family>/LICENSE_FONT`. Font family names are
referenced by string in `src/ui/theme.ts`; the faces are loaded in
`src/ui/fonts.ts` and built into the Android app via `expo-font` in
`app.config.ts`. If loading fails, React Native falls back to the system font
automatically.
