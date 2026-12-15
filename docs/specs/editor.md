# PixelToPieces — Interactive In-Browser Design Editor Specification (Phase 2)

Companion to [PIXELTOPIECES.md](../../PIXELTOPIECES.md) and [architecture_parameters.yaml](../architecture_parameters.yaml).

---

## 1. Scope & Architecture

- **Target App:** `apps/web/src/features/design-editor/`
- **Canvas Engine:** Fabric.js (`fabric@^6.9.1`)
- **Integration Strategy:** Exports print-ready 300 DPI PNG files directly to the existing `POST /api/v1/uploads` endpoint, validates against `POST /api/v1/preflight/validate`, and attaches `artworkFileId` to the cart via `POST /api/v1/cart/items`. Design JSON state (`EditorDocument`) is persisted client-side per artwork ID and product draft for re-editing, with explicit `localStorage` quota reporting (`StorageSaveResult`).

---

## 2. Coordinate System & Print Geometry

1. **Full-Bleed Canvas:**
   - $\text{fullWidthMm} = \text{trimWidthMm} + 2 \times \text{bleedMm}$
   - $\text{fullHeightMm} = \text{trimHeightMm} + 2 \times \text{bleedMm}$
2. **Display Sizing:**
   - Screen canvas scales proportionally to fit within a $560 \times 400\text{ px}$ viewport envelope using `getDisplayPixelsPerMm(dimensions)` so every SKU (Visiting Card, A4 Letterhead, A5 Flyer, DL Envelope) fits comfortably at `100%` zoom.
3. **300 DPI Print Export Dimensions:**
   - $\text{exportPx} = \text{round}\left(\frac{\text{fullMm}}{25.4} \times \text{dpi}\right)$
   - Visiting Card (`85×55 mm` + `3 mm` bleed) → `1075 × 720 px`
   - A4 Letterhead (`210×297 mm` + `3 mm` bleed) → `2551 × 3579 px`
   - A5 Flyer (`148×210 mm` + `3 mm` bleed) → `1819 × 2551 px`
   - DL Envelope (`220×110 mm` + `3 mm` bleed) → `2669 × 1370 px`
4. **Live Print Guides Overlay:**
   - **Bleed (Red Dashed):** Outer boundary of full-bleed canvas (`+bleedMm`).
   - **Trim (Cyan Solid + Corner Crop Marks):** Finished cut boundary inset by `bleedMm`.
   - **Safe Zone (Green Dashed):** Critical text/logo margin inset by `bleedMm + safetyMarginMm`.
   - Guides are rendered on a `pointer-events-none` DOM overlay scaled in lockstep with `zoom` and are never included in exported artwork.

---

## 3. Editor Features

- **Object Types:** Interactive `IText` (double-click inline edit), Shapes (`Rect`, `Circle`, `Triangle`, `Line`), Uploaded Images/Logos (`PNG`, `JPG`, `SVG` up to `10 MB`).
- **Manipulation:** Drag, resize, rotate, duplicate (`Ctrl/Cmd+D`), delete (`Delete`/`Backspace`), arrow-key nudge (`1 px` / `10 px` with `Shift`), align to trim bounds (left/center/right/top/middle/bottom).
- **Layer Management:** Select, toggle visibility, lock/unlock, reorder (`Bring Forward`, `Send Backward`, `Bring to Front`, `Send to Back`), and delete.
- **Styling:** Font family, font size, bold/italic/underline, text alignment, line height, letter spacing, fill color, shape stroke width/color, corner radius, opacity, and per-side canvas background color.
- **Multi-Side & History:** Front and Back sides stored in `EditorDocument.sides`, with independent per-side Undo/Redo history stacks (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` / `Ctrl/Cmd+Y`), plus orientation flip (Portrait / Landscape) and copy-front-to-back support.
- **Export Safety:** Offscreen `StaticCanvas` renders the serialized Fabric state to exact 300 DPI pixel dimensions (`image/png`) with embedded `pHYs` 300 DPI metadata (`11811` pixels/meter) without disturbing active zoom or selection; failed uploads surface an inline error and never fail silently.

---

## 4. Importing Existing Printable Designs (`designImport.ts`)

- **Dedicated Import Flow:** Separate **Import Design** (`PNG`, `JPG`, `JPEG` up to `25 MB` and `48 MP`) keeps raster artwork imports distinct from standalone **Upload Logo / Image** layers.
- **File & Pixel Validation:** Validates filename extension, MIME type, binary magic bytes (`PNG`/`JPEG`), and decoded pixel dimensions before placing onto the canvas.
- **Aspect-Preserving Fit & Prepress Diagnostics:** Places imported artwork proportionally within the product Trim box (or Safe/Bleed bounds via the Properties panel) without stretching, detects effective print DPI against the `300 DPI` target, and warns on low resolution or trim aspect mismatch.
- **Storage & Backup Protection:** High-resolution camera uploads exceeding browser storage budgets are normalized safely (`<= 2400 px` max edge when needed), original unmasked pixel data is retained per session in memory for Undo/Restore (`Restore Original Background`), and `localStorage` `QuotaExceededError` is surfaced explicitly instead of failing silently.

---

## 5. Client-Side OCR & Background Reconstruction (`ocrService.ts`, `ocrGeometry.ts`, `imageProcessing.ts`, `OcrReviewModal.tsx`)

- **Tesseract.js v6 Integration:** Runs entirely in the browser via `createWorker('eng', OEM.LSTM_ONLY)` with `{ blocks: true }`, progressive status updates (`0–100%`), responsive scan cancellation (`AbortController` + worker termination), automatic upscaling (`minTargetWidth = 1500 px`) for crisp contact-text detection, and automatic dark-background luminance inversion + retry.
- **Layout Geometry & Duplicate Prevention:** Splits multi-column horizontal gaps into independent line segments (`splitLineWordsIntoSegments`), maps pixel bounding boxes accurately to Fabric canvas coordinates (`mapImageBboxToCanvas`), estimates text color/weight/alignment from local pixel sampling (`analyzeLineRegionPixels`), deduplicates overlapping detections, and supports replacing prior OCR layers to avoid text duplication.
- **Review & Reconstruction Workflow:** Users inspect, edit, toggle, resize, recolor, and re-scan detected lines in `OcrReviewModal` before converting them into independently editable `IText` layers (`editorRole: 'ocr-text'`).
- **Original Raster Text Removal:** Neighbor-aware perimeter sampling and bilinear edge interpolation (`maskRegionsInPixelBuffer`) clean raster text off solid and smooth-gradient backgrounds while guarding against cross-line contamination and disabling automatic masking by default on complex textures/gradients with a clear warning banner.

---

## 6. Logo Extraction, Background Cleanup & Replacement (`LogoExtractorModal.tsx`, `imageProcessing.ts`)

- **Region Cropping:** Users drag a selection rectangle directly over any uploaded design to crop a logo or graphic emblem into its own independent `Image` layer (`editorRole: 'extracted-logo'`).
- **Source Masking:** Automatically masks the cropped logo bounding box on the source background (optional toggle, with complex-background warnings) so moving, resizing, or replacing the logo does not leave a duplicate ghost underneath.
- **Transparency & Manual Refinement:** Provides edge flood-fill (`Outer Edges`) and global color-key (`All Matching Color`) background removal with interactive color picker, tolerance slider, edge feathering, plus manual `Eraser` and `Restore` brushes over a checkerboard preview.
- **Logo Replacement & Properties:** Selected logos expose `Extract / Crop Logo`, `Clean Background / Eraser`, `Replace Logo / Image`, opacity, alignment, and fit-to-bounds controls.

---

## 7. Editable Templates & Sample Designs (`templates.ts`, `sampleDesigns.ts`, `TemplatePickerModal.tsx`)

- **Editable Fabric Templates (`EDITOR_TEMPLATES`):** Includes 4 dual-sided (`Front + Back`) Visiting Card templates plus templates for Corporate Letterhead (`A4`), Marketing Flyer (`A5`), and Executive Envelope (`DL`). Every template constructs independent, editable Fabric v6 `IText`, shape (`Rect`, `Circle`, `Line`), and inline SVG `Image` layers serialized with `editorId`, `editorName`, and `editorRole`.
- **Sample Printable PNGs (`SAMPLE_PRINTABLE_DESIGNS`):** Ships 8 flattened `300 DPI` PNG sample designs under `apps/web/public/sample-designs/` (minimalist solid, corporate multi-style, modern with logo, dark background, gradient/complex background, A4 letterhead, A5 flyer, DL envelope) importable directly from the `Templates & Samples` modal for testing OCR and logo editing.

---

## 8. Known Limitations

- **Font Matching:** Client-side OCR (`tesseract.js`) extracts text strings, approximate sizes, bold/regular weight heuristic, and colors, but cannot identify arbitrary licensed commercial typefaces; extracted text maps to the Studio's bundled fonts (`Inter`, `Montserrat`, `Playfair Display`, `Lora`, `Roboto`, `Space Mono`), adjustable by the user.
- **Complex & Photographic Backgrounds:** Per-region bilinear background masking reconstructs uniform and gently graded backgrounds cleanly, but complex textures, busy photography, or gradients crossing directly behind text cannot be flawlessly inpainted automatically; the Studio flags `complex` regions with an amber warning and provides manual cleanup / Undo / `Restore Original Background`.
- **Raster Logo Extraction:** Cropped logos remain raster PNG layers (`FabricImage`) rather than auto-traced editable vector curves (`Path`).
- **Browser Storage Capacity:** Offline editable layer persistence uses `localStorage` (~5 MB origin quota). Extremely large multi-photo documents automatically warn when `QuotaExceededError` occurs while still uploading and attaching the flattened 300 DPI PNG artwork to MinIO/Cart.
