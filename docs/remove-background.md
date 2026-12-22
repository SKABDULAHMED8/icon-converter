# Edit > Remove background

Local, rule-based removal of one flat background colour. It is not AI, does no segmentation and uploads nothing.

## How it works
Ported from SignStudio (`src/photo/processing/background.js`) into `bg-remove.js`.

1. Sample the outer border and take the median RGB (transparent border pixels are ignored).
2. Flood fill (4 directions) inward from every border pixel.
3. A pixel joins the fill if its RGB distance to the edge colour is at most `tolerance + feather`.
4. Alpha only: distance up to `tolerance` becomes fully transparent; between `tolerance` and `tolerance + feather` fades linearly; with `feather = 0` the edge is hard.
5. RGB values are never changed. Existing transparency is kept. Enclosed areas that match the background but do not touch the edge are kept.

Defaults: tolerance 34 (0 to 220), feather 18 (0 to 120). Limit: 8 megapixels, checked before any allocation.

## Where it sits in the pipeline
`decodeFile()` -> `S.work` -> **Apply removal (same size, so the crop box stays valid)** -> `getPiece()` -> `renderEntry()` -> `refresh()` -> `IcoEncoder`.

- The panel previews on copies. `S.work` changes only on Apply. Cancel changes nothing.
- The first Apply stores the pre-removal canvas in `S.bgSnap`. Restore puts it back.
- Rotate and flip transform `S.bgSnap` too, so Restore after a rotation returns the rotated original.
- Opening a new image clears all removal state.

## Acceptance criteria and the check for each
| Criterion | Check |
|---|---|
| White background + dark foreground, and dark background + bright foreground are removed | unit |
| Enclosed background-coloured holes stay | unit, e2e (disc with a hole) |
| Existing alpha kept, RGB untouched, input not mutated | unit |
| Feather gives partial alpha, feather 0 gives a hard edge | unit |
| Bad buffers, tolerance, feather and images over 8 MP give readable errors | unit, e2e (9 MP image) |
| Transparent pixels survive BMP 32-bit encoding | unit |
| Transparent corner in every size for BMP 4/8/24/32 and PNG | e2e |
| Edit menu: click, Esc, click outside, arrow keys, Enter, accessible names, SVG icons | e2e |
| Cancel leaves the exported ICO byte-identical | e2e |
| Restore returns a byte-identical original; Restore after rotate returns the rotated original | e2e |
| PNG, JPG, WEBP, GIF, BMP, TIFF, SVG, ICO, HEIC inputs work | e2e |
| Works offline, no external hosts contacted, no page errors | e2e |
| Mobile: menu inside viewport, 44 px items, no horizontal overflow | e2e |

Run: `npm test` (unit), `npm run check` (syntax), `npm run build` (regenerate pages), `python3 tests/e2e/run.py` (needs playwright, pillow, pillow-heif).

## Limitations
- Only one flat colour that touches the edge. Gradients, shadows, textures and photos with busy backgrounds will leave residue or remove nothing.
- If the subject touches the edge and matches the background colour, it is removed too. Lower the tolerance.
- BMP 24, 8 and 4-bit keep on/off transparency only. Use BMP 32-bit or PNG for soft edges. The app shows a notice.
- Browsers store canvas colour premultiplied, so the colour of fully transparent pixels is not kept in the output. The original is kept for Restore.
- Peak memory for an 8 MP image is roughly 200 MB. Allocation failure shows an error message.
- Web version only. The Windows installer (`IconConverter.zip`) is unchanged.

## Revert
Work lives on `feature/remove-background`. `main` is unchanged until release. To undo after merging: `git revert <merge-or-commit>`; the pre-feature state is `origin/main` at `2b95f35`.
