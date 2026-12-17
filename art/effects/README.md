# Effect pictures

`build_effects.py` cuts our own block pictures (`assets/blocks/`) into candy pieces
and draws the glow, ring, spark, puff, streak and star. It writes to the candy
stage's assets. Run it again after any change to the blocks:

```
python art/effects/build_effects.py
```

Needs Python 3.12 with Pillow and NumPy. Licences: `assets/licenses/ART_LICENSES.md`.
