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
| Label size | Block geometry is stored in points on the label the layout was drawn on, with pins per block (like constraints in a design tool): on a label of another size a block keeps its distance from the edges it is pinned to, or stretches with the label. Font sizes stay in pt. (Revised 2026-12-18: the first design stored fractions of the label, so a copy of Classic made on Avery 5160 spread its lines 1.5× apart on the taller L7160.) |
| Rendering | Approach A: the browser editor draws the label with DOM; the layout is sent as JSON with the PDF request and ReportLab renders it. |
| Block styling | No borders, backgrounds, padding or shapes. A block is an invisible box; only its content prints. Text is black. |
| Editor engine | `react-moveable` (drag, resize, snapping) + `@scena/react-guides` (guide lines) + `react-selecto` (multi-select), inside our own Tailwind UI. pdfme and Polotno were considered and rejected (pdfme: antd UI, absolute mm, JS-side PDF generation; Polotno: paid licence). |

## 1. Layout model

```ts
interface LabelLayout {
  version: 2 // version 1 (fractions, no pins) is read by the frontend as drawn on Avery 5160
  id: string
  name: string
  width: number // the label the blocks were drawn on (pt, 0 < width ≤ 5000)
  height: number
  marginX: number // that template's inner margins (label_margin_x/y)
  marginY: number
  gap: number // pt kept between text and a block it flows around (0–20)
  blocks: Block[] // array order = stacking order (last is on top)
}

type Block = TextBlock | IconBlock

interface BlockBase {
  id: string
  x: number // left edge, pt from the label's left (0 ≤ x, x + w ≤ width)
  y: number // top edge, pt from the label's top (0 ≤ y, y + h ≤ height)
  w: number // pt, > 0
  h: number // pt, > 0
  // On a label of another size (Δ = new size − drawn size): left/top keep x/y; right/bottom
  // move by Δ; center/middle move by Δ/2; stretch keeps x/y and grows w/h by Δ. The box is then
  // cut to the label; a block left with no room doesn't print. A cut doesn't move text: it is
  // aligned vertically in the uncut box, except text sized to its box ("fit", "wrap").
  // Template margins: where the new template's marginX/marginY differ from the layout's, edges
  // move with them (x: both sides; y: only the top, as label_margin_y is the space above).
  // Defaults: left, top.
  pinX?: 'left' | 'center' | 'right' | 'stretch'
  pinY?: 'top' | 'middle' | 'bottom' | 'stretch'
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
  overflow: 'shrink' | 'fit' | 'truncate' | 'wrap' | 'hide'
  lineHeight: number // multiple of font size, used by `wrap` (default 1.2)
  avoid: boolean // flow around visible blocks stacked above this one (default true)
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
3. Apply `uppercase`, then cut the text to its first 200 characters (no ellipsis; fitting adds
   one if it truncates further). Fallbacks are cut the same way. A template's tokens can
   resolve to far more than the 200-character template (`{name}` 33 times), and this bounds the
   work of fitting every label.
4. Fitting at `size`: if the text fits the available span (see `avoid`) (and, for `wrap`, the box height), use it.
   Otherwise try each fallback in order (also resolved and upper-cased); the first that fits
   wins. If none fits, take the **last** candidate (the shortest by intent) into the overflow
   mode:
   - `shrink`: reduce size in 0.5 pt steps down to `minSize`; if still too wide, truncate with
     `...` (today's `fit_text_to_width`). A line of capitals that fits the label but for the
     tail of a J or Q then moves up, as far as its box's top, and shrinks by what that leaves
     too tall (not below `minSize`). Classic's divider letter uses `shrink`.
   - `fit`: ignore `size`. Sizes are tried from the largest 0.5 pt step ≤ min(72, box height ÷
     the font's line height (ascent − descent) per pt) — but never below `minSize` — down to
     `minSize`; at each size the first candidate whose single line fits the span wins. If none
     does, the last candidate is truncated at `minSize`. So when the box is shorter than one
     line even at `minSize`, only `minSize` is tried: the first candidate that fits the width at
     `minSize`, else the last truncated at `minSize` (the line then overflows the box height).
   `shrink` and `fit` try every candidate (text, then fallbacks) at each size before going
   smaller.
   - `truncate`: keep `size`, cut with `...`.
   - `wrap`: greedy word wrap at `size`, lines `size × lineHeight` apart; lines that don't fit
     the box height are dropped and the last kept line ends in `...`.
   - `hide`: keep `size`; if no candidate fits the span, the block prints nothing (and takes no
     room from the blocks below it).

   Truncation (`shrink`, `fit`, `truncate`, `wrap`) keeps the longest prefix `text[:k]` with
   `width(text[:k] + "...") ≤ span` and appends `...`; the whole text if it fits; `...` alone
   when even one character doesn't fit — and then `...` may be wider than the span (today's
   behaviour). A wrapped line that loses the lines after it always gets the `...`, cut the
   same way.
5. Position: horizontally by `align` within the available span, vertically by `valign` using
   the font's ascent/descent (top: baseline = box top + ascent × size; bottom: baseline = box
   bottom + descent × size, descent being negative; middle: centred between those).

**Flowing around blocks (`avoid`).** Like Word's square text wrapping: a text block's available
span starts as its box's width, then every visible block stacked *above* it that takes up room
overlapping the box vertically takes the horizontal interval `[left − gap, right + gap]` of that
room out of the span; the widest remaining piece is used (leftmost on a tie). The room a block
takes up:
- an **icon** that prints: its whole **box** (horizontal and vertical extent), whatever the
  drawing's shape — text wraps around the icon's frame, so a tall, narrow mana symbol keeps the
  text as far away as a square one;
- a **text** block: each printed line's drawn extent (its advance width × ascent-to-descent);
- a block that prints nothing (hidden, all tokens empty, missing icon, `hide` that didn't fit):
  nothing.

If nothing of positive width is left, the text block prints nothing. Blocks are resolved from
the top of the stack down, so what a block takes up is known before anything below it flows
around it. This is how text moves right of a mana symbol only when one is printed, and stops
before a divider letter only on letter dividers.

**Measuring text.** Width = sum of per-character advance widths × size / 1000 (no kerning),
which is exactly ReportLab's `stringWidth`. Every advance in the bundled fonts is an integer or a
multiple of 1/256 (1000 or 2048 units per em), so sums of them are exact in a double and the
order of addition never changes a width: a candidate is measured once and its width at any size
is `advance sum × size / 1000`. The backend exports each font's advance widths
(Latin, Latin-1, Latin Extended-A, general punctuation, ™), default width, ascent, descent and
cap height as `font-metrics.json`; the frontend measures with that table instead of
`canvas.measureText`, so both sides make identical fitting decisions (and tests run in jsdom).
Truncation appends `...` (three dots), as today.

**Characters** everywhere in this section (the 200-character cut, truncation prefixes,
per-character advances) are Unicode code points, as Python's `str` counts them: the frontend
iterates with `Array.from(text)` / `for…of`, never `.length` or `.slice` on UTF-16 units. A code
point missing from a font's table measures `defaultWidth`. Wrap's words are Python's
`str.split()` runs (split on any Unicode whitespace, U+001C–U+001F included); the frontend splits
with the same character set, not JavaScript's `\s`.

Icons: scaled to fit the box keeping aspect ratio (scale from the parsed drawing's own size,
as today), then placed by `align`/`valign`. A missing icon leaves its box empty; no other block moves.

### Fonts

Font ids (each a single TTF face, bundled in `backend/fonts/` and `frontend/public/fonts/`):

| Id | Face |
|---|---|
| `EBGaramondBold` | EB Garamond Bold (today's line 1) |
| `EBGaramondRegular` | EB Garamond Regular |
| `EBGaramondItalic` | EB Garamond Italic |
| `SourceSansProRegular` | Source Sans Pro Regular (today's line 2) |
| `SourceSans3Bold` | Source Sans 3 Bold (Source Sans Pro's successor) |
| `CinzelBold` | Cinzel Bold (fantasy display caps) |
| `OswaldRegular` | Oswald Regular (condensed) |
| `LibreBaskervilleRegular` | Libre Baskerville Regular |
| `InterRegular` | Inter Regular |
| `JetBrainsMonoRegular` | JetBrains Mono Regular |

All are OFL-licensed; each folder keeps the licence files. The new faces are static instances
made with fontTools from the variable fonts in `google/fonts` (ReportLab can't pick a weight in a
variable font). Existing `FONT_*` env overrides keep
working for the two current fonts.

### Classic (default) layout

Classic is **generated per template** by `classic_layout(template)` (Python, with a TypeScript
twin), from the template's real `label_width/height` and `label_margin_x/y`. A single fixed
Classic in fractions can't reproduce today's labels: the inner top margin is 3.8–8 pt and label
heights run 48–109 pt, so proportional positions would move the second line by up to ~17 pt.
Generated per template, Classic prints what today's renderer prints on every template. When the
user edits Classic, the editor starts from `classic_layout(current template)`; the saved copy is
an ordinary layout drawn on that template's label. Classic's pins keep a copy close to Classic on
other templates: its text rows are pinned top and stretch across, the set symbol and the
divider letter are pinned top-right, the mana symbol top-left. The editor always
edits on the current template's label: a layout drawn on another size opens where its pins put it,
and saving stores it as drawn on this one.

Blocks (stacking order bottom → top), with today's constants (`FONT_SIZE_ROW1` 11 pt EB Garamond
Bold, `FONT_SIZE_ROW2` 10 pt Source Sans Pro, 4 pt between lines, symbol box
`min(30, 40 % of width on labels < 60 pt)` × 25 pt, gap 5 pt or 3 pt on labels < 60 pt):

1. Line 1, sets: `{short_name}`, box from the left margin to the symbol area; `truncate`.
2. Line 1, Types tab: `{card_type}`, box to the right margin.
3. Line 2, plain set: `{code} - {released:MMMM yyyy}`, fallbacks `{code} - {released:MMM yyyy}`,
   `{code} - {released:yyyy}`; shown when `rarity` and `divider_type` are empty.
4. Line 2, rarity divider: `{code} - {rarity}`; shown when `rarity` present, `divider_type` empty.
5. Line 2, type divider: `{divider_color} - {divider_type}`.
6. Line 2, Types tab: `{color}`.
7. Set symbol icon, top-right, `align: right`, `valign: top`.
8. Mana symbol icon, left, `align: left`, `valign: top`, in a box `min(symbol width, 25)` pt
   wide — the width today's renderer reserves for it whatever its shape — so text starts that
   width plus the gap right of the margin. Omitted on templates too narrow for it, as today (or
   shown on the Types tab only, where there's no set symbol and so more room).
9. Divider letter `{letter}`, EB Garamond Bold at 36 pt on every template (like the rows and the
   symbol; it was `min(0.5 × label height, 40)`, so copies didn't match), overflow
   `shrink` down to 18 pt, centred (so letters line up down a sheet) in a box that ends a gap before the set symbol, as tall as the symbol's
   and level with it. The box is 36.8 pt wide (the widest letter, W, is 36.7 pt) but starts no
   further left than a gap after the text start, which is past the mana symbol wherever one can
   print on set labels, so one block serves both. Where that leaves less than 18.5 pt (a W at 18 pt), there is none.

Lines 1–6 flow around blocks 8–9 (`avoid`), which reproduces today's shifts. Blocks whose tokens
are all empty don't print, so the sets/Types-tab variants need no conditions.

Acceptance: for every built-in template and two custom ones (a narrow < 60 pt and a tall one),
for set, long-name, rarity, letter, type-divider and Types-tab labels — with a square mana symbol
and with a tall one (Multicolor's shape, 54 × 100) — Classic draws the same strings with the same
fonts, and text baselines and icon placements within 0.5 pt of a golden capture of today's
renderer. Every captured case is compared; there are no known differences (on labels too narrow
for a divider letter, Classic leaves it out as today's renderer does).

`backend/tests/fixtures/label_layouts/` holds the backend-generated `font-metrics.json`,
`classic-layouts.json` (Classic per template) and `planner-cases.json` (layouts × items × label
sizes → expected draw operations); a test fails when they're stale, and the frontend's tests
read them for parity.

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
  the editor only. Blocks hidden for the current sample (a `showWhen` that fails, or all tokens
  empty) are hidden in the canvas too; a "Show hidden blocks" toggle reveals them faded.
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
→ Classic for the request's template, so old tabs and API callers keep working. Validation
(Pydantic) — 400 through the existing error envelope on failure, like the other form fields:
- `version == 1`; 1–40 blocks; unique block ids; ≤ 4 `showWhen` conditions per block.
- `0 ≤ x, y < 1`, `w, h > 0`, `x + w ≤ 1`, `y + h ≤ 1` (with a small float tolerance).
- `text` ≤ 200 chars; ≤ 5 fallbacks; tokens reference known non-icon fields; format strings
  ≤ 20 chars. Resolved text is cut to 200 chars when a label is planned (see Text resolution).
- `font` (≤ 64 chars) in the allowlist; `showWhen` fields ≤ 64 chars and known (so an error
  message never echoes a long unknown name); `4 ≤ minSize ≤ size ≤ 72`; `1 ≤ lineHeight ≤ 3`; `0 ≤ gap ≤ 20`.
- The whole `label_layout` string ≤ 64,000 chars. An empty string means Classic, like an absent
  field; anything else that isn't a valid layout (whitespace only included) is a 400.
- JSON keys are camelCase (`showWhen`, `minSize`, `lineHeight`) on both sides.
- Request body limits stay as they are (`BodySizeLimitMiddleware`).

**Backend modules** (new package `src/label_layouts/`).
- `fonts.py` — font ids → files; registers every face once at import (moved out of
  `pdf_generator.py`).
- `model.py` — Pydantic model and validation; `parse_label_layout(raw) -> LabelLayout`.
- `fields.py` — `label_fields(item, view_mode) -> dict[str, str]` for every label kind (reusing
  `abbreviate_set_name`, `RARITIES`), token parsing and date formatting.
- `text_fit.py` — candidate choice, overflow modes, truncation, wrapping; linear in the length
  of the candidates (each measured once).
- `planner.py` — `plan_label(layout, width, height, values, icon_sizes) -> list[TextOp | IconOp]`:
  `showWhen`, empty-token rule, stacking, `avoid`, alignment. Pure (no canvas), label-local
  coordinates with the origin top-left and y down.
- `classic.py` — `classic_layout(template) -> LabelLayout`.
- `export.py` — writes the parity fixtures.
- `PDFGenerator(…, label_layout=None)`: `_draw_label` resolves the label's icons, calls
  `plan_label`, and draws the operations (icons through the existing SVG cache, form XObjects and
  rarity tinting). The hard-coded layout code (`_draw_label_text`, `_calculate_symbol_position`,
  `letter_font_size` / `letter_baseline_y` call sites, the date fallback logic) moves into
  `classic.py` or is removed. `FONT_SIZE_ROW1/2`, `SET_SYMBOL_MAX_WIDTH` and `LETTER_*` stay as
  Classic's constants.

**Frontend modules.**
- `src/types/labelLayout.ts` — the model types.
- `src/utils/layoutEngine.ts` — the TS twin of `fields`, `text_fit`, `planner` and `classic`.
  Text is measured with `font-metrics.json` (copied from the backend export; the contract test
  checks the copy). `LabelRender` draws with SVG `<text>` at the planned baselines, using the
  bundled fonts through `@font-face`.
- `src/utils/layoutValidation.ts` — the same rules as the backend model, for storage and import.
- `src/components/LabelRender/` — draws one label as absolutely positioned DOM at a given scale.
  Used by the editor canvas and the template page preview.
- `src/hooks/useLabelLayouts.ts` — localStorage `mtg-label-label-layouts`
  (`{ selectedId, layouts[] }`), validated on read, synced across tabs with the `storage`
  event (pattern of `useCustomTemplates`).
- `src/components/LabelLayoutEditor/` — the editor (lazy).
- `PDFGenerator` sends `label_layout` when the selected layout isn't Classic.

**Renderer parity.** `planner-cases.json` and `classic-layouts.json` (see Classic) are generated
by the backend; frontend Vitest runs the TS planner and Classic builder over them and must match
to 0.01 pt. Because both sides measure with the same width table, fitting decisions match
exactly; what can still differ is the browser's glyph drawing (kerning), which the real PDF
preview shows.

**CSP.** Fonts are served from the app's own origin; `default-src 'self'` already allows them.
No `vercel.json` change needed.

## 4. Errors

- Invalid stored or imported layout: rejected with a message naming the first problem
  ("Block 3: unknown field {foo}"); corrupt storage falls back to Classic and drops the bad entry.
- Empty layout (no blocks) is invalid for saving; the editor shows a hint instead.
- Selected layout id no longer exists (deleted in another tab): fall back to Classic.
- Font fails to load in the browser: preview uses the CSS fallback and shows "preview may
  differ"; the PDF is unaffected.
- Backend 400 on a bad layout: shown through the existing error display.

## 5. Testing

Backend:
- Model validation: each rule, valid and invalid.
- `label_fields` for set, rarity, letter, type divider, Types tab; date formats and unparsable
  dates.
- Renderer: fallback choice, each overflow mode, alignment, `showWhen`, empty-token blocks,
  missing icon.
- Classic parity: the golden capture described under Classic (all templates, all label kinds),
  recorded from the current renderer before it's replaced.
- `/generate-pdf` with and without `label_layout`; 400 cases.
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

1. **Backend** — fonts, layout model, fields, planner, Classic, optional `label_layout` field,
   parity fixtures. No visible change for existing users.
2. **Frontend foundation** — types, `layoutEngine`, validation, `LabelRender`, Classic JSON,
   fonts, `useLabelLayouts`, layout picker, import/export, sending `label_layout`. Custom
   layouts are usable via import before the editor exists.
3. **Editor** — react-moveable/guides/selecto canvas, palette, properties, toolbar, undo/redo,
   sample bar, real PDF preview.

## Out of scope

Font upload, colours, borders, backgrounds, shapes/lines, rotation, per-label-kind layouts,
server-side storage or sharing of layouts, images other than set/mana symbols.
