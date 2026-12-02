# Optional: numbered arrows and the screenshot checker

Use when the manual explains a screen element by element ("1 — filter, 2 — history…").

## Pipeline

```
scenario shot -> manual/raw_<locale>/<name>.png + <name>.anchors.json   (CSS px rects of named targets)
annotate.js   -> manual/overlays_<locale>/<name>.svg (inspect, never edit) + manual/<locale>/<name>.png (final)
check_shots.js-> fails on anything wrong; writes manual/contact_<locale>.png (all pictures on one sheet)
```

- **Anchors**: at shot time, record `{width, height, anchors: {key: {x,y,w,h}}, meta: {scene, viewport, fixtureHash}}`
  for every target the arrows need (from `flt-semantics-identifier` / aria-label rects). Every target must exist, have
  an area, and lie inside the picture.
- **Annotations** (`fixtures/annotations.json`): per picture, a list of `{number, target, labelOffset: {dx, dy}}`;
  the badge sits at the target's center + offset, the arrow ends on the target's edge. Errors (not silent clipping):
  badge outside the picture, badge on its target or on another badge, arrow shorter than the badge radius + 15 px.
  Numbers run 1..n. Fix by changing `labelOffset` after looking at the picture.
- Draw with `sharp`: compose the SVG over the raw PNG; final size = raw size.

## Checker (`npm run shots:check`)

Fail on: missing picture or anchor file; picture size ≠ scene viewport; final size ≠ raw size; anchor missing/empty/
outside; a `\screen`/`\imgblock` of the `.tex` naming a missing file; a generated picture no manual uses; pictures from
other fixtures than the current ones (hash in `meta`); and, when `baseline/` exists, more than 0.6 % of pixels clearly
different (channel delta > 40) — font rasterization is tolerated, real changes are not. `--update-baseline` after a
deliberate change.

## Tests of the scripts (`node --test`)

Every scene action/assertion named in the fixtures is implemented; annotation numbers run 1..n; anchor validation
accepts good and rejects missing/empty/out-of-bounds rects; layout rejects badges outside or on targets.
