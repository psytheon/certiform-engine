# Certificate Templates

Each folder under `templates/<template-id>/` defines a certificate layout used by `renderCertificate(templateId, data)`. Shared static TrueType fonts live in `templates/_fonts/`.

## Adding a Designer Template

### 1. Prepare the Background File

Export the certificate artwork from Figma, Illustrator, Canva, or Affinity with the dynamic areas left completely empty:

- **Aspect ratio:** `3:2` landscape (recommended minimum **`3000 × 2000` px** for crisp print output).
- **Supported formats:** `background.png` (preferred), `background.jpg`, or single-page `background.pdf`.
- **Empty areas:** Leave the spaces for **recipient full name**, **event title**, **date / series line**, **verification QR code**, and **verification code** blank. Keep all static graphics, logos, borders, titles, and signature lines baked into the artwork.

Place the file in a new directory:

```text
templates/
  _fonts/
  default/
  my-event-2026/
    background.png
    template.json
```

### 2. Copy `template.json`

Copy `templates/default/template.json` into `templates/my-event-2026/template.json`, then update:

1. `"id": "my-event-2026"`
2. `"background": { "file": "background.png" }`
3. Set `"decorate": null` and remove `"staticTexts"` (static placeholder decorations and texts are only drawn when `"background"` is `null`).

> **Note:** For PNG/JPG backgrounds, the renderer automatically scales the PDF page height to `600 pt` while preserving the image's exact aspect ratio (a `3000 × 2000` image renders as `900 × 600 pt`). For PDF backgrounds, the first page's native dimensions are preserved.

### 3. Measure Normalized Boxes from a Filled Sample

All coordinates use a **normalized `0..1` coordinate system with top-left origin** so the same `template.json` works regardless of export resolution.

Export a temporary *filled* mockup (with sample text and QR placed where you want them) at pixel dimensions `(W, H)` (for example `3000 × 2000`), then measure each bounding box's top-left corner `(px, py)` and size `(pw, ph)`:

```text
x = px / W
y = py / H
w = pw / W
h = ph / H
```

For **QR boxes** (`kind: "qr"`), `size` is normalized to the **page height** so the QR code always remains a square:

```text
x    = px / W
y    = py / H
size = qrSidePx / H
```

For **font sizes** (`size`, `minSize`, and optional `letterSpacing`), values are specified in points at a reference page height of **`1000` units** and scaled linearly (`actualPt = value * (pageHeight / 1000)`):

```text
size = fontPxOnMockup * (1000 / H)
```

For example, on a `3000 × 2000` mockup, a `120 px` headline corresponds to `size: 60` (`60 * 600 / 1000 = 36 pt` on the final `900 × 600 pt` PDF).

### 4. Fonts

Add any custom **static** `.ttf` files (not variable `[wght]` fonts) to `templates/_fonts/` alongside their license file (`OFL.txt`), verify full Turkish character coverage (`ğ Ğ ı İ ş Ş ç Ç ö Ö ü Ü`), and map them under `"fonts"` in `template.json` using paths relative to `templates/`:

```json
"fonts": {
  "serifRegular": "_fonts/Spectral-Regular.ttf",
  "serifBold": "_fonts/Spectral-Bold.ttf",
  "sansRegular": "_fonts/Lato-Regular.ttf"
}
```

### 5. Preview & Verify

Update your event config's certificate action (`template: "my-event-2026"`) or render a local sample PDF via `scripts/render-sample.ts` (passing a long Turkish name and two-line event title) to verify alignment, wrapping, and QR scanability before publishing.

## Field Templates (`"template"`)

A text field may set `"template"` to wrap or embed values. Placeholders: `{fullName}`, `{fullNameDative}` (Turkish dative suffix with apostrophe: `’a`, `’e`, `’ya`, `’ye`, `’na`), `{eventTitle}`, `{dateLine}`, `{code}`, `{speaker}`. A field keyed `speaker` draws the event's `speaker` (the `default` template uses it for its "Konuşmacı" signature column). Extra field keys (e.g. `"sentence"`) are drawn only when they have a template, e.g. `"template": "{fullNameDative} bu belge verilmiştir."`.
