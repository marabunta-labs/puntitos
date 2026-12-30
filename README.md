# Puntitos

**Turn any drawing into a connect-the-dots puzzle.** Upload a picture, decide which parts become numbered dots and which stay drawn, tweak everything in an editor, and print a ready-to-use sheet.

**Live: https://puntitos-puce.vercel.app**

Everything runs in the browser — no backend, no accounts, and your images are never uploaded.

![Editor](docs/editor.png)

## Features

- **Any drawing in, black & white out** — line art, solid shapes (converted to their outline) or photos (edge detection), with an adjustable threshold, inversion and smoothing.
- **Zones** — paint each part of the drawing as *dots*, *fixed drawing* (stays drawn as-is, e.g. the eyes and face) or *ignore*. One click on **outer silhouette** keeps only the outline as dots.
- **Dot suggestions** — four difficulty presets with previews (very easy → hard) plus any number you type, up to what the lines of the drawing can hold (well over a thousand in a detailed photo); dots placed at the corners or evenly spaced. Dots and numbers shrink by themselves when they get close together, and you are told when they will print very small.
- **Groups** — separate pieces get their own colour and numbering. Numbers, `A B C`, `a b c`, prefixes, custom start, or continue after the previous group.
- **A real editor** — move, add, delete and draw dots; drag the numbers; reverse a stroke, open/close it, change its order or start point; undo/redo.
- **Print-ready** — A4 or Letter, portrait or landscape, optional title, colour or black & white. Export **PDF** (optionally with a solution page), **PNG** or **SVG**, with or without the solution lines.
- **Save & reopen** your work as a single `.puntitos.json` file (image, zones, dots and settings).
- **8 built-in examples** that each showcase a different feature, and an interface in **English, Español, Français, Deutsch and Português**.

| Zones | Print |
| --- | --- |
| ![Zones](docs/zones.png) | ![Print](docs/print.png) |

## How it works

1. The image is thresholded to a binary mask (or turned into edges / an outline).
2. The mask is split by zone. Pixels marked *dots* are thinned to a 1-pixel skeleton (Zhang–Suen), short spurs are pruned and touching branches are joined into strokes.
3. Each stroke is simplified with Douglas–Peucker; the tolerance is binary-searched so the total number of vertices matches the requested count, and when corners are not enough the rest are spread along the lines. Nearby corner vertices are merged back into a single sharp corner, and strokes that meet at a junction share one dot (labelled e.g. `34, 49`). Photos use an adaptive edge threshold.
4. Strokes are chained by nearest endpoint, and label positions are chosen greedily to avoid overlapping the lines, the other dots, the other labels and the fixed drawing.

Everything lives in [`src/lib`](src/lib); the UI is a single React component plus an SVG editor stage.

## Development

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
npm test         # dot count, thresholds and silhouettes (needs Node 24 or later)
```

Stack: [Vite](https://vite.dev), React, TypeScript and [jsPDF](https://github.com/parallax/jsPDF). No other runtime dependencies.

### Adding a language

Copy the `en` block in [`src/i18n.ts`](src/i18n.ts), translate the values, and register the new dictionary in `LANGS` and `DICTS`. TypeScript will complain until every key is present.

### Adding an example

Add a drawing function and a preset (mode, silhouette, number of dots, grouping…) to [`src/lib/examples.ts`](src/lib/examples.ts), plus its `exName` / `exNameD` strings in every language.

## Contributing

Issues and pull requests are welcome — especially new languages, new examples and drawings that the skeletonizer handles badly (please attach the image).

## License

[MIT](LICENSE)
