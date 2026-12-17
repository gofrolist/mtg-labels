# Label layout editor — design

Date: 2026-12-17
Status: approved in brainstorming, awaiting spec review
Supersedes: PR #71 (closed; 9-position preset model, 327 commits behind `main`). Only ideas are
carried over, not code.

## Goal

Let users design what is printed on each label: drag fields (set name, code, release date, set
symbol, rarity, …) onto the label, move and resize them freely, choose font and size, align them
inside their box, and save the result as a named layout. The editor is simple — closer to a
lightweight Word/CorelDRAW text-box editor than a design suite — with undo/redo, reset to
default and a default layout that reproduces today's label.

## Decisions (from brainstorming)

| Topic | Decision |
|---|---|
| Label kinds | One layout covers every label (set, rarity/letter/type divider, Types tab). Fields that don't apply are empty; blocks can be shown only when a field is present/empty. |
| Fonts | Curated set of ~10 open-licence fonts, bundled in both frontend and backend. No uploads. |
| Text blocks | Template text with inserted fields, e.g. `{code} - {released:MMMM yyyy}`, plus fallbacks. |
| Label size | Block geometry is stored as fractions of the label, so a layout stretches to any template. Font sizes stay in pt; text shrinks to fit where needed. |
| Rendering | Approach A: the browser editor draws the label with DOM; the layout is sent as JSON with the PDF request and ReportLab renders it. |
| Block styling | No borders, backgrounds, padding or shapes. A block is an invisible box; only its content prints. Text is black. |
| Editor engine | `react-moveable` (drag, resize, snapping) + `@scena/react-guides` (guide lines) + `react-selecto` (multi-select), inside our own Tailwind UI. pdfme and Polotno were considered and rejected (pdfme: antd UI, absolute mm, JS-side PDF generation; Polotno: paid licence). |

## 1. Layout model

```ts
interface LabelLayout {
  version: 1
  id: string
  name: string
  blocks: Block[] // array order = stacking order (last is on top)
}

type Block = TextBlock | IconBlock

interface BlockBase {
  id: string
  x: number // left edge, fraction of label width (0–1)
  y: number // top edge, fraction of label height (0–1)
  w: number // fraction of label width, > 0, x + w ≤ 1
  h: number // fraction of label height, > 0, y + h ≤ 1
  align: 'left' | 'center' | 'right'
  valign: 'top' | 'middle' | 'bottom'
  showWhen?: Condition[] // all must hold; empty/absent = always shown
  locked?: boolean // editor only: can't be moved/resized by mouse
}

interface Condition {
  field: FieldId
  present: boolean // true: field must be non-empty; false: field must be empty
}

interface TextBlock extends BlockBase {
  type: 'text'
  text: string // template: literal text with {field} or {field:format} tokens
  fallbacks: string[] // shorter templates tried in order when `text` doesn't fit (≤ 5)
  font: FontId
  size: number // pt, 4–72; the maximum size for `shrink`, ignored by `fit`
  minSize: number // pt, lower bound for `shrink` and `fit`
  uppercase: boolean
  overflow: 'shrink' | 'fit' | 'truncate' | 'wrap'
  lineHeight: number // multiple of font size, used by `wrap` (default 1.2)
}

interface IconBlock extends BlockBase {
  type: 'icon'
  source: 'set_symbol' | 'mana_symbol'
}
```

Coordinates are measured from the label's top-left corner over the full label (template
`label_width` × `label_height`), not inside the template's `label_margin_x/y`. Classic encodes
today's margins in its block positions.

### Fields

| Group | Field id | Value | Empty when |
|---|---|---|---|
| Set | `name` | Full set name | Types tab |
| Set | `short_name` | `abbreviate_set_name(name)` | Types tab |
| Set | `code` | Set code, upper-case | Types tab |
| Set | `released` | Release date; format tokens below, default `MMMM yyyy` | no date / Types tab |
| Set | `set_type` | Scryfall set type, humanised (`expansion` → `Expansion`) | Types tab |
| Set | `card_count` | Card count | missing / Types tab |
| Divider | `rarity` | `Common` / `Uncommon` / `Rare` / `Mythic` | not a rarity divider |
| Divider | `rarity_code` | `C` / `U` / `R` / `M` | not a rarity divider |
| Divider | `letter` | Alphabet divider letter | not a letter divider |
| Divider | `divider_color` | Colour of a type divider | not a type divider (or no colour) |
| Divider | `divider_type` | Card type of a type divider | not a type divider |
| Card type | `card_type` | Card type (Types tab) | not Types tab |
| Card type | `color` | Colour (Types tab) | not Types tab |
| Icon | `set_symbol` | Set icon, tinted by rarity on rarity dividers | no icon / Types tab |
| Icon | `mana_symbol` | Mana symbol of `color` (Types tab) or `divider_color` | no colour |

Icon fields are valid in `showWhen` and as `IconBlock.source`, not as text tokens.

Date format tokens: `yyyy` (2024), `yy` (24), `MMMM` (September), `MMM` (Sep), `MM` (09),
`dd` (05). Anything else in the format is literal. If `released_at` doesn't parse as
`YYYY-MM-DD`, the raw string is used whatever the format (today's behaviour).

### Text resolution

1. Skip the block unless every `showWhen` condition holds.
2. Resolve tokens in `text`. If every token resolved empty, the block prints nothing. (A block of
   literal text only always prints.)
3. Apply `uppercase`.
4. Fitting at `size`: if the text fits the box width (and, for `wrap`, the box height), use it.
   Otherwise try each fallback in order (also resolved and upper-cased); the first that fits
   wins. If none fits, take the **last** candidate (the shortest by intent) into the overflow
   mode:
   - `shrink`: reduce size in 0.5 pt steps down to `minSize`; if still too wide, truncate with
     `…` (today's `fit_text_to_width`).
   - `fit`: ignore `size`; use the largest size ≥ `minSize` whose single line fits both box
     width and box height (cap height ≤ box height). Used for the big divider letter.
   - `truncate`: keep `size`, cut with `…`.
   - `wrap`: greedy word wrap at `size`, lines `size × lineHeight` apart; lines that don't fit
     the box height are dropped and the last kept line ends in `…`.
5. Position: horizontally by `align`, vertically by `valign` using the font's ascent/descent
   (top = ascent touches the box top; bottom = descent touches the box bottom; middle = centred
   between them).

Icons: scaled to fit the box keeping aspect ratio (using the SVG's content box, as today), then
placed by `align`/`valign`. A missing icon leaves its box empty; no other block moves.

### Fonts

Font ids (each a single TTF face, bundled in `backend/fonts/` and `frontend/public/fonts/`):

| Id | Face |
|---|---|
| `EBGaramondBold` | EB Garamond Bold (today's line 1) |
| `EBGaramondRegular` | EB Garamond Regular |
| `EBGaramondItalic` | EB Garamond Italic |
| `SourceSansProRegular` | Source Sans Pro Regular (today's line 2) |
| `SourceSansProBold` | Source Sans Pro Bold |
| `CinzelBold` | Cinzel Bold (fantasy display caps) |
| `OswaldRegular` | Oswald Regular (condensed) |
| `LibreBaskervilleRegular` | Libre Baskerville Regular |
| `InterRegular` | Inter Regular |
| `JetBrainsMonoRegular` | JetBrains Mono Regular |

All are OFL-licensed; each folder keeps the licence files. Existing `FONT_*` env overrides keep
working for the two current fonts.

### Classic (default) layout

Classic rebuilds today's hard-coded label from blocks, using `showWhen` for the cases where
today's renderer moves things:

- Set symbol icon, top-right, `align: right`, `valign: top`, `showWhen: [set_symbol present]`.
- Mana symbol icon, left, square, `showWhen: [mana_symbol present]`.
- Line 1 (EB Garamond Bold 11 pt, `shrink`): `{short_name}`; a second copy starting after the
  mana symbol, shown only when `mana_symbol` is present (and the first only when it is empty).
  Types tab uses `{card_type}` the same way.
- Line 2 (Source Sans Pro 10 pt, `shrink`): set labels `{code} - {released:MMMM yyyy}` with
  fallbacks `{code} - {released:MMM yyyy}`, `{code} - {released:yyyy}`; rarity dividers
  `{code} - {rarity}`; type dividers `{divider_color} - {divider_type}`; Types tab `{color}`.
  Each variant is its own block with `showWhen`.
- Divider letter: EB Garamond Bold, `fit`, `align: right`, left of the set symbol,
  `showWhen: [letter present]`.

For example, the set label's line 2 is shown when `rarity` and `divider_type` are both empty,
the rarity divider's when `rarity` is present and `divider_type` is empty, and the type
divider's when `divider_type` is present (a type divider keeps line 2 when it is also a rarity
divider, as today).

Exact acceptance: on Avery 5160 Classic produces the same strings as today's renderer for every
label kind, with text baselines and icon boxes within 0.5 pt. On other templates it may differ
by a few points (positions are now proportional; the symbol was a fixed 30 pt), which is
accepted.

Classic is a JSON file kept in `backend/src/label_layouts/classic.json` and
`frontend/src/constants/classicLayout.json`; `backend/tests/unit/test_frontend_contract.py`
asserts the two are identical (as it already does for templates and limits), and that both
font lists match.

## 2. Editor UI

A **"Label layout"** panel opened from the template settings (next to the template picker),
lazy-loaded so the main bundle doesn't grow. Three columns on desktop; on narrow screens the
palette and properties stack under the canvas.

**Fields palette (left).** Fields grouped as in the table above, plus *Free text*. Dragging a
field onto the canvas creates a block at the drop point: a text field becomes a text block
containing `{field}` (default font Source Sans Pro Regular 10 pt, `shrink`); an icon field
becomes an icon block. Clicking a field while a text block's template input is focused inserts
the token at the caret.

**Canvas (centre).**
- The label at the selected template's proportions (custom template included), on white with a
  faint label outline; zoom "Fit" (default) and 100–400 %.
- Blocks are rendered by `LabelRender` with the current sample item, plus a dashed outline in
  the editor only.
- `react-moveable`: drag to move, 8 handles to resize, snapping to label edges, label centre
  lines and other blocks' edges/centres with guide lines; Alt disables snapping. Moves are
  clamped inside the label. Locked blocks can be selected but not moved.
- `react-selecto`: Shift-click and rubber-band multi-select; group move/resize.
- Keyboard: arrows nudge 1 % (Shift 5 %), Delete/Backspace removes, Ctrl/Cmd+D duplicates,
  Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z (and Ctrl+Y) redo, Esc deselects. Shortcuts are ignored
  while typing in an input.
- **Sample bar** above the canvas: a set picker (default: a set with a long name) and a label
  kind switch — *Set*, *Rarity divider*, *Letter divider*, *Type divider*, *Types tab* — so
  every `showWhen` case and fallback can be checked.

**Properties (right), for the selection.**
- Text: template input with field chips, font, size, min size, UPPERCASE, overflow, line height
  (wrap only), fallbacks list (add/remove/reorder).
- Icon: source.
- Both: align left/centre/right, valign top/middle/bottom (icon buttons), "Show only when"
  (a list of field + present/empty conditions, all must hold), lock, bring forward / send backward, numeric X/Y/W/H in the
  template's unit.
- Multi-selection: align/distribute selected blocks, delete, duplicate.

**Toolbar (top).** Layout picker (Classic + saved layouts), Undo, Redo, Save, Save as…, Rename,
Delete, **Reset** (to the last saved version, or to Classic when editing Classic), Export JSON,
Import JSON, **Preview real PDF**.

**Undo/redo.** The editor state is a reducer over the draft layout; every committed change
(drag end, resize end, property change, add/delete) pushes the previous draft onto a history
stack capped at 100. Continuous drags commit once at the end. Undo history lasts for the
editing session. Leaving with unsaved changes asks for confirmation.

**Preview real PDF.** Sends a `/generate-pdf` request for the sample item (one label, current
template, current draft layout) and shows the returned PDF in a small dialog (object/iframe
from a blob URL), so browser vs. ReportLab differences are visible before printing.

Classic is read-only: editing it starts an unsaved draft that must be saved under a new name.

## 3. Rendering and data flow

**Request.** `/generate-pdf` gains an optional form field `label_layout` (JSON string). Absent
→ Classic, so old tabs and API callers keep working. Validation (Pydantic) — 422 through the
existing error envelope on failure:
- `version == 1`; 1–40 blocks; unique block ids; ≤ 4 `showWhen` conditions per block.
- `0 ≤ x, y < 1`, `w, h > 0`, `x + w ≤ 1`, `y + h ≤ 1` (with a small float tolerance).
- `text` ≤ 200 chars; ≤ 5 fallbacks; tokens reference known non-icon fields; format strings
  ≤ 20 chars.
- `font` in the allowlist; `4 ≤ minSize ≤ size ≤ 72`; `1 ≤ lineHeight ≤ 3`.
- Request body limits stay as they are (`BodySizeLimitMiddleware`).

**Backend modules.**
- `src/services/label_layout.py` — Pydantic model, validation, Classic loader.
- `src/services/label_fields.py` — `label_fields(item, view_mode) -> dict[str, str]` for every
  label kind, reusing `abbreviate_set_name`, `RARITIES`, mana symbol lookup.
- `src/services/layout_renderer.py` — token resolution, `showWhen`, fallback choice, overflow
  modes, alignment, icon fitting. Icons go through the existing SVG cache, form XObjects
  (`_svg_form`) and rarity tinting.
- `PDFGenerator` takes `label_layout: LabelLayout`; `_draw_label` computes the label rectangle
  and calls the renderer. The hard-coded layout code (`_draw_label_text`,
  `_calculate_symbol_position`, `letter_font_size` / `letter_baseline_y`, the fallback date
  logic, `FONT_SIZE_ROW*`/`SET_SYMBOL_MAX_WIDTH`/`LETTER_*` settings if nothing else uses them)
  is removed.
- Fonts registered once at import, as today.

**Frontend modules.**
- `src/types/labelLayout.ts` — the model types.
- `src/utils/layoutEngine.ts` — the TS twin of `label_fields` + `layout_renderer` resolution:
  fields, date formats, `showWhen`, fallback choice, overflow. Text is measured with
  `canvas.measureText` on the bundled fonts (loaded through `FontFace` before measuring).
- `src/utils/layoutValidation.ts` — the same rules as the backend model, for storage and import.
- `src/components/LabelRender/` — draws one label as absolutely positioned DOM at a given scale.
  Used by the editor canvas and the template page preview.
- `src/hooks/useLabelLayouts.ts` — localStorage `mtg-label-label-layouts`
  (`{ selectedId, layouts[] }`), validated on read, synced across tabs with the `storage`
  event (pattern of `useCustomTemplates`).
- `src/components/LabelLayoutEditor/` — the editor (lazy).
- `PDFGenerator` sends `label_layout` when the selected layout isn't Classic.

**Renderer parity.** A shared fixture file (`backend/tests/fixtures/layout_cases.json`) lists
layouts × label items with the expected resolved string of each block and which candidate
(text or fallback index) was chosen at a given box width. Backend unit tests and frontend
Vitest both read it, so a change to one renderer's rules without the other fails CI. Width
measurements near a boundary may still differ by a hair between browser and ReportLab; the real
PDF preview is the user-facing answer to that.

**CSP.** Fonts are served from the app's own origin; `default-src 'self'` already allows them.
No `vercel.json` change needed.

## 4. Errors

- Invalid stored or imported layout: rejected with a message naming the first problem
  ("Block 3: unknown field {foo}"); corrupt storage falls back to Classic and drops the bad entry.
- Empty layout (no blocks) is invalid for saving; the editor shows a hint instead.
- Selected layout id no longer exists (deleted in another tab): fall back to Classic.
- Font fails to load in the browser: preview uses the CSS fallback and shows "preview may
  differ"; the PDF is unaffected.
- Backend 422 on a bad layout: shown through the existing error display.

## 5. Testing

Backend:
- Model validation: each rule, valid and invalid.
- `label_fields` for set, rarity, letter, type divider, Types tab; date formats and unparsable
  dates.
- Renderer: fallback choice, each overflow mode, alignment, `showWhen`, empty-token blocks,
  missing icon.
- Classic parity: for each label kind on Avery 5160, strings identical to today's output and
  positions within 0.5 pt (captured from the current renderer before it's removed, stored as a
  fixture).
- `/generate-pdf` with and without `label_layout`; 422 cases.
- Shared fixture cases. Coverage stays ≥ 80 %.

Frontend:
- `layoutEngine` against the shared fixtures.
- `layoutValidation` and `useLabelLayouts` (storage, cross-tab sync, fallback to Classic).
- Editor reducer: add, move, resize, delete, duplicate, z-order, lock, undo/redo, history cap,
  reset.
- RTL: dropping a palette field creates a block; property edits update the render.
- Import/export round-trip.
- Manual: drag/resize/snapping in a real browser; real PDF preview vs. canvas on Avery 5160,
  L7157 and a custom template.

## 6. Rollout

Three PRs, each squash-merged when green and branched from the updated `main`. Each is a
`feat` (releasable):

1. **Backend** — fonts, layout model, `label_fields`, renderer, Classic, optional
   `label_layout` field, parity fixture. No visible change for existing users.
2. **Frontend foundation** — types, `layoutEngine`, validation, `LabelRender`, Classic JSON,
   fonts, `useLabelLayouts`, layout picker, import/export, sending `label_layout`. Custom
   layouts are usable via import before the editor exists.
3. **Editor** — react-moveable/guides/selecto canvas, palette, properties, toolbar, undo/redo,
   sample bar, real PDF preview.

## Out of scope

Font upload, colours, borders, backgrounds, shapes/lines, rotation, per-label-kind layouts,
server-side storage or sharing of layouts, images other than set/mana symbols.
