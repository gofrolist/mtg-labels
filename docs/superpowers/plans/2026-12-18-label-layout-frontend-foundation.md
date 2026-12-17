# Label Layout Frontend Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The frontend understands label layouts: it can preview a label exactly as the backend plans it, keep saved layouts in the browser, import/export them as JSON, pick one in the template panel and send it with the PDF request — everything except the drag-and-drop editor (PR 3).

**Architecture:** A TypeScript twin of the backend's `src/label_layouts/` (template fields, text fitting, planner, Classic builder) lives in `frontend/src/utils/layoutEngine/`, measures text with the backend-exported advance-width table, and is proven equal to the backend by Vitest tests over the backend's parity fixtures. A validator mirrors the backend model; a `useLabelLayouts` hook stores layouts in localStorage; `LabelRender` draws one planned label as SVG; a "Label Layout" card in the template panel picks, imports, exports, deletes and previews layouts; `PDFGenerator` sends the chosen layout as `label_layout`.

**Tech Stack:** React 19, TypeScript 6 (strict), Vite 8, Vitest 5 + Testing Library + jsdom, Tailwind 4, Bun. Backend side: Python 3.15, the existing `src/label_layouts/export.py`.

**Spec:** `docs/superpowers/specs/2026-12-17-label-layout-editor-design.md` (sections 1, 3 "Frontend modules" / "Renderer parity", 4, 5, 6 item 2). Backend PR #527 is merged; its code is the reference implementation.

**About "complete code" in this plan:** Tasks 4–6 port existing, reviewed Python (`backend/src/label_layouts/text_fit.py`, `planner.py`, `classic.py`) to TypeScript. The Python source *is* the complete code: the task gives the exact TypeScript signatures, the porting rules that matter, and tests (the backend's parity fixtures plus exact values computed from the backend). Every other task has its full code here.

## Global Constraints

- Work in `frontend/` (except Task 1 in `backend/`, and the CI filter in Task 2). Bun only (`bun install`, `bun run …`); no npm/yarn. No new runtime dependencies in this PR.
- Code style: ESLint + Prettier — single quotes, no semicolons, 2-space indent, print width 100, trailing commas ES5, arrow parens avoid. Unused vars start with `_`. Strict TypeScript.
- Tests: Vitest + RTL + jsdom, import helpers from `'vitest'` (no globals). Tests that read files from disk start with `// @vitest-environment node` and read with `node:fs` (never `import` a file outside `frontend/` — the Vercel build type-checks `src/`).
- CI runs `bun run lint`, `bun run format:check`, `bun run test:coverage` (thresholds in `vitest.config.ts`: statements 75, branches 70, functions 67, lines 77 — new code needs tests), `bun run build`. All must pass before each commit (`bun run test` for speed while iterating).
- Layout JSON is camelCase (`showWhen`, `minSize`, `lineHeight`) exactly like the backend. "Characters" are Unicode code points (`Array.from(text)`, never `.length`/`.slice` on strings that hold user text). A code point missing from a font's width table measures `defaultWidth`. Wrap splits on Python `str.split()` whitespace: `[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]`.
- Limits (spec §3): `version == 1`; 1–40 blocks; unique block ids (1–40 chars); ≤ 4 `showWhen` conditions; `0 ≤ x, y < 1`, `0 < w, h ≤ 1`, `x + w ≤ 1`, `y + h ≤ 1` (tolerance 1e-6); `text` and each fallback 1–200 chars; ≤ 5 fallbacks; tokens reference known non-icon fields; formats only on `released`, ≤ 20 chars; `font` in the allowlist; `4 ≤ minSize ≤ size ≤ 72`; `1 ≤ lineHeight ≤ 3`; `0 ≤ gap ≤ 20`; layout id 1–64 chars, name 1–80 chars; whole layout JSON ≤ 64,000 chars; resolved text cut to 200 code points. A layout the frontend accepts must be accepted by the backend (stricter is allowed, looser is not): unknown properties are rejected, like the backend's `extra="forbid"`.
- Defaults when a property is absent: `align 'left'`, `valign 'top'`, `showWhen []`, `locked false`, `fallbacks []`, `minSize 4`, `uppercase false`, `overflow 'shrink'`, `lineHeight 1.2`, `avoid true`, layout `gap 5`.
- Parity: the TS planner and Classic builder must reproduce `backend/tests/fixtures/label_layouts/planner-cases.json` and `classic-layouts.json` (planner numbers within 0.001 pt; Classic numbers within 1e-9). Never edit a backend fixture by hand; regenerate with `make -C backend layout-fixtures`.
- localStorage key `mtg-label-label-layouts` (via `utils/localStorage.ts` with key `label-layouts`), shape `{ selectedId, layouts[] }`, validated on read, synced across tabs with the `storage` event.
- Commits: Conventional Commits, `feat(frontend): …` for user-visible work, `test`/`chore`/`docs`/`ci` otherwise; end every commit message with the session trailer lines the controller gives you. Never push; the controller opens the PR.

---

## File Structure

**Backend (Task 1)**
- Modify `backend/src/label_layouts/export.py` — also write `label-fields.json`.
- Modify `backend/tests/unit/test_label_export.py` — freshness test covers it.
- Create (generated) `backend/tests/fixtures/label_layouts/label-fields.json`.

**Frontend data and assets (Task 2)**
- Create `frontend/public/fonts/*.ttf`, `frontend/public/fonts/OFL*.txt` — copies of `backend/fonts/`.
- Create `frontend/public/mana/mana_*.svg` — copies of `backend/static/images/mana_*.svg`.
- Create `frontend/src/data/font-metrics.json`, `frontend/src/data/label-fields.json` — copies of the backend fixtures.
- Modify `frontend/package.json` (script `layout:sync`), `frontend/.prettierignore`, `frontend/src/index.css` (`@font-face`), `.github/workflows/frontend-ci.yml` (path filters).
- Create `frontend/src/__tests__/labelLayoutContract.test.ts` — the copies equal the backend's.

**Engine (Tasks 3–6)** — `frontend/src/utils/layoutEngine/`
- `frontend/src/types/labelLayout.ts` — model types, id lists, draw-op types.
- `template.ts` — field ids, `parseTemplate`, `formatDate`, `resolveTemplate`.
- `fields.ts` — `abbreviateSetName`, `labelFields`, `rarityKey`, `manaColor`.
- `fonts.ts` — metrics table access, `charAdvances`, `stringWidth`, `fontMetrics`.
- `textFit.ts` — `truncate`, `wrapLines`, `fitText`.
- `planner.ts` — `planLabel`.
- `classic.ts` — `classicLayout`, `letterFontSize`.
- `index.ts` — re-exports.
- Tests in `frontend/src/utils/layoutEngine/__tests__/`.

**Validation, storage, rendering, UI (Tasks 7–11)**
- `frontend/src/utils/layoutValidation.ts` — `validateLayout`, `parseLayoutJson`.
- `frontend/src/hooks/useLabelLayouts.ts` — storage hook.
- `frontend/src/utils/labelIcons.ts` — icon sizes from SVG, mana symbol files.
- `frontend/src/components/LabelRender/LabelRender.tsx` — SVG label.
- `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.tsx` — the template-panel card.
- Modify `TemplateCustomizer.tsx`, `App.tsx`, `PDFGenerator.tsx`, `api/client.ts`, `utils/templateUtils.ts`.
- Docs: `frontend/CLAUDE.md`, root `CLAUDE.md` unchanged.

---

### Task 1: Export label-field data for the frontend (backend)

**Files:**
- Modify: `backend/src/label_layouts/export.py`
- Modify: `backend/tests/unit/test_label_export.py`
- Create (generated): `backend/tests/fixtures/label_layouts/label-fields.json`

**Interfaces:**
- Produces: `export.label_field_data() -> dict` and the file `label-fields.json`:
  `{"abbreviations": {full: short}, "maxSetNameLength": 32, "textFields": [sorted ids], "iconFields": [sorted ids], "limits": {"maxTemplateLength": 200, "maxResolvedTextLength": 200, "maxLayoutJsonLength": 64000, "maxDateFormatLength": 20, "maxNameLength": 64}}`

- [ ] **Step 1: Write the failing test**

In `backend/tests/unit/test_label_export.py`, add `("label-fields.json", export.label_field_data),` to the `parametrize` list of `test_fixture_is_up_to_date`, and append:

```python
@pytest.mark.unit
def test_label_field_data_lists_fields_and_limits():
    data = export.label_field_data()
    assert data["abbreviations"]["Adventures in the Forgotten Realms"] == "Forgotten Realms"
    assert data["maxSetNameLength"] == 32
    assert "short_name" in data["textFields"] and "set_symbol" not in data["textFields"]
    assert data["iconFields"] == ["mana_symbol", "set_symbol"]
    assert data["limits"]["maxLayoutJsonLength"] == 64_000
```

Run: `cd backend && uv run pytest tests/unit/test_label_export.py -q`
Expected: FAIL — `AttributeError: module 'src.label_layouts.export' has no attribute 'label_field_data'`.

- [ ] **Step 2: Implement**

In `backend/src/label_layouts/export.py`, extend the imports:

```python
from src.config import ABBREVIATION_MAP, LABEL_TEMPLATES, MAX_SET_NAME_LENGTH
from src.label_layouts.fields import ICON_FIELDS, MAX_DATE_FORMAT_LENGTH, TEXT_FIELDS
from src.label_layouts.model import (
    MAX_LAYOUT_JSON_LENGTH,
    MAX_NAME_LENGTH,
    MAX_RESOLVED_TEXT_LENGTH,
    MAX_TEMPLATE_LENGTH,
    LabelLayout,
)
```

(merge with the existing `from src.config import …` and `from src.label_layouts.model import LabelLayout` lines rather than duplicating them), add after `classic_layouts()`:

```python
def label_field_data() -> dict:
    """What the frontend needs to resolve fields and validate layouts like the backend."""
    return {
        "abbreviations": dict(ABBREVIATION_MAP),
        "maxSetNameLength": MAX_SET_NAME_LENGTH,
        "textFields": sorted(TEXT_FIELDS),
        "iconFields": sorted(ICON_FIELDS),
        "limits": {
            "maxTemplateLength": MAX_TEMPLATE_LENGTH,
            "maxResolvedTextLength": MAX_RESOLVED_TEXT_LENGTH,
            "maxLayoutJsonLength": MAX_LAYOUT_JSON_LENGTH,
            "maxDateFormatLength": MAX_DATE_FORMAT_LENGTH,
            "maxNameLength": MAX_NAME_LENGTH,
        },
    }
```

and add `("label-fields.json", label_field_data()),` to the tuple in `write()`.

- [ ] **Step 3: Generate and test**

Run: `cd backend && make layout-fixtures && uv run pytest tests/unit/test_label_export.py -q && uv run ruff check && uv run ruff format --check . && uv run pyright`
Expected: `label-fields.json` written; PASS; clean. Running `make layout-fixtures` again leaves `git status` clean.

- [ ] **Step 4: Commit**

```bash
git add backend/src/label_layouts/export.py backend/tests/unit/test_label_export.py backend/tests/fixtures/label_layouts/label-fields.json
git commit -m "chore(backend): export label-field data for the frontend"
```

---

### Task 2: Fonts, mana symbols and backend data in the frontend

**Files:**
- Create: `frontend/public/fonts/` (10 `.ttf` + 8 `OFL*.txt`), `frontend/public/mana/` (7 `mana_*.svg`), `frontend/src/data/font-metrics.json`, `frontend/src/data/label-fields.json` — all copied by the new script
- Modify: `frontend/package.json`, `frontend/.prettierignore`, `frontend/src/index.css`, `.github/workflows/frontend-ci.yml`
- Test: `frontend/src/__tests__/labelLayoutContract.test.ts`

**Interfaces:**
- Produces: CSS font families named exactly as the font ids (`font-family: 'EBGaramondBold'` …); public URLs `/fonts/<file>` and `/mana/mana_<color>_<code>.svg`; JSON modules `src/data/font-metrics.json` (`{ [fontId]: { label, file, ascent, descent, capHeight, defaultWidth, widths: { [codepoint: string]: number } } }`) and `src/data/label-fields.json` (Task 1's shape).

- [ ] **Step 1: Write the failing contract test**

`frontend/src/__tests__/labelLayoutContract.test.ts`:

```ts
// @vitest-environment node
/**
 * The frontend's copies of backend label-layout data must be byte-for-byte the
 * backend's: fonts (the PDF draws with them), mana symbols, the font width table
 * and the field data. Refresh them with `bun run layout:sync`.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const frontend = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const backend = (path: string) => fileURLToPath(new URL(`../../../backend/${path}`, import.meta.url))

const fontFiles = readdirSync(backend('fonts')).filter(f => /\.(ttf|txt)$/.test(f))
const manaFiles = readdirSync(backend('static/images')).filter(f => /^mana_.*\.svg$/.test(f))

describe('label layout assets match the backend', () => {
  it.each(fontFiles)('public/fonts/%s', file => {
    expect(readFileSync(frontend(`public/fonts/${file}`))).toEqual(
      readFileSync(backend(`fonts/${file}`))
    )
  })

  it.each(manaFiles)('public/mana/%s', file => {
    expect(readFileSync(frontend(`public/mana/${file}`))).toEqual(
      readFileSync(backend(`static/images/${file}`))
    )
  })

  it.each(['font-metrics.json', 'label-fields.json'])('src/data/%s', file => {
    expect(readFileSync(frontend(`src/data/${file}`), 'utf8')).toBe(
      readFileSync(backend(`tests/fixtures/label_layouts/${file}`), 'utf8')
    )
  })

  it('declares an @font-face for every font', () => {
    const css = readFileSync(frontend('src/index.css'), 'utf8')
    const metrics = JSON.parse(readFileSync(frontend('src/data/font-metrics.json'), 'utf8')) as Record<
      string,
      { file: string }
    >
    for (const [id, { file }] of Object.entries(metrics)) {
      expect(css).toContain(`font-family: '${id}';`)
      expect(css).toContain(`url('/fonts/${file}')`)
    }
  })
})
```

Run: `cd frontend && bun run test src/__tests__/labelLayoutContract.test.ts`
Expected: FAIL (files missing).

- [ ] **Step 2: Add the sync script and copy**

In `frontend/package.json` `scripts`, add after `"api:gen:watch"`:

```json
    "layout:sync": "mkdir -p public/fonts public/mana src/data && cp ../backend/fonts/*.ttf ../backend/fonts/*.txt public/fonts/ && cp ../backend/static/images/mana_*.svg public/mana/ && cp ../backend/tests/fixtures/label_layouts/font-metrics.json ../backend/tests/fixtures/label_layouts/label-fields.json src/data/"
```

Run: `cd frontend && bun run layout:sync`

Append to `frontend/.prettierignore`:

```
# Copies of backend label-layout data (bun run layout:sync); compared byte-for-byte
src/data/*.json
public/mana
```

- [ ] **Step 3: Declare the fonts**

Append to `frontend/src/index.css` (one rule per font; file names from `src/data/font-metrics.json`):

```css
/* Label layout fonts: the same files the backend prints with (bun run layout:sync).
   Only loaded when a label preview uses them. */
@font-face { font-family: 'EBGaramondBold'; src: url('/fonts/EBGaramond-Bold.ttf') format('truetype'); font-display: swap; }
@font-face { font-family: 'EBGaramondRegular'; src: url('/fonts/EBGaramond-Regular.ttf') format('truetype'); font-display: swap; }
@font-face { font-family: 'EBGaramondItalic'; src: url('/fonts/EBGaramond-Italic.ttf') format('truetype'); font-display: swap; }
@font-face { font-family: 'SourceSansProRegular'; src: url('/fonts/SourceSansPro-Regular.ttf') format('truetype'); font-display: swap; }
@font-face { font-family: 'SourceSans3Bold'; src: url('/fonts/SourceSans3-Bold.ttf') format('truetype'); font-display: swap; }
@font-face { font-family: 'CinzelBold'; src: url('/fonts/Cinzel-Bold.ttf') format('truetype'); font-display: swap; }
@font-face { font-family: 'OswaldRegular'; src: url('/fonts/Oswald-Regular.ttf') format('truetype'); font-display: swap; }
@font-face { font-family: 'LibreBaskervilleRegular'; src: url('/fonts/LibreBaskerville-Regular.ttf') format('truetype'); font-display: swap; }
@font-face { font-family: 'InterRegular'; src: url('/fonts/Inter-Regular.ttf') format('truetype'); font-display: swap; }
@font-face { font-family: 'JetBrainsMonoRegular'; src: url('/fonts/JetBrainsMono-Regular.ttf') format('truetype'); font-display: swap; }
```

Check every `file` value in `src/data/font-metrics.json` matches these URLs (the test enforces it); then run `bun run format` so Prettier lays the rules out in its own style.

- [ ] **Step 4: Run Frontend CI when backend label-layout data changes**

In `.github/workflows/frontend-ci.yml`, add these three lines to BOTH the `on.push.paths` list and the `dorny/paths-filter` `frontend:` filter list (next to `'frontend/**'`):

```yaml
      - 'backend/fonts/**'
      - 'backend/static/images/mana_*.svg'
      - 'backend/tests/fixtures/label_layouts/**'
```

(match each list's existing indentation).

- [ ] **Step 5: Run and commit**

Run: `cd frontend && bun run test src/__tests__/labelLayoutContract.test.ts && bun run lint && bun run format:check`
Expected: PASS.

```bash
git add frontend/public/fonts frontend/public/mana frontend/src/data frontend/package.json frontend/.prettierignore frontend/src/index.css frontend/src/__tests__/labelLayoutContract.test.ts .github/workflows/frontend-ci.yml
git commit -m "feat(frontend): bundle the label fonts, mana symbols and layout data"
```

---

### Task 3: Layout types and template fields

**Files:**
- Create: `frontend/src/types/labelLayout.ts`
- Create: `frontend/src/utils/layoutEngine/template.ts`
- Create: `frontend/src/utils/layoutEngine/fields.ts`
- Test: `frontend/src/utils/layoutEngine/__tests__/template.test.ts`, `frontend/src/utils/layoutEngine/__tests__/fields.test.ts`
- Modify: `frontend/src/__tests__/labelLayoutContract.test.ts` (id lists and limits match `label-fields.json`)

**Interfaces:**
- Consumes: `src/data/label-fields.json`, `src/data/font-metrics.json` (Task 2); `RARITIES` from `src/constants/rarities.ts`.
- Produces (types): `CLASSIC_ID = 'classic'`, `FONT_IDS`, `FontId`, `TEXT_FIELD_IDS`, `TextFieldId`, `ICON_FIELD_IDS`, `IconFieldId`, `FieldId`, `Align`, `Valign`, `Overflow`, `Condition`, `TextBlock`, `IconBlock`, `Block`, `LabelLayout`, `LabelGeometry`, `TextOp`, `IconOp`, `DrawOp`, `LabelValues`, `IconSizes`, `LabelItem`, `LabelViewMode`.
- Produces (template.ts): `MAX_DATE_FORMAT_LENGTH = 20`, `DEFAULT_DATE_FORMAT = 'MMMM yyyy'`, `interface Token { field: TextFieldId; fmt: string | null }`, `parseTemplate(text: string): (string | Token)[]` (throws `Error` with the backend's messages), `formatDate(raw: string, fmt: string): string`, `resolveTemplate(parts: (string | Token)[], values: LabelValues, limit?: number): string | null`, `isTextField(id: string): id is TextFieldId`, `isIconField(id: string): id is IconFieldId`.
- Produces (fields.ts): `abbreviateSetName(name: string): string`, `rarityKey(item: LabelItem, viewMode: LabelViewMode): Rarity | null`, `manaColor(item: LabelItem, viewMode: LabelViewMode): string | null`, `labelFields(item: LabelItem, viewMode: LabelViewMode): Record<TextFieldId, string>`.

- [ ] **Step 1: Write the types**

`frontend/src/types/labelLayout.ts`:

```ts
/**
 * Label layouts: what is printed on each label, as blocks placed on it.
 * Mirrors the backend model (backend/src/label_layouts/model.py); JSON keys are
 * camelCase on both sides. Geometry is in fractions of the label, fonts in pt.
 */

export const FONT_IDS = [
  'EBGaramondBold',
  'EBGaramondRegular',
  'EBGaramondItalic',
  'SourceSansProRegular',
  'SourceSans3Bold',
  'CinzelBold',
  'OswaldRegular',
  'LibreBaskervilleRegular',
  'InterRegular',
  'JetBrainsMonoRegular',
] as const
export type FontId = (typeof FONT_IDS)[number]

export const TEXT_FIELD_IDS = [
  'name',
  'short_name',
  'code',
  'released',
  'set_type',
  'card_count',
  'rarity',
  'rarity_code',
  'letter',
  'divider_color',
  'divider_type',
  'card_type',
  'color',
] as const
export type TextFieldId = (typeof TEXT_FIELD_IDS)[number]

export const ICON_FIELD_IDS = ['set_symbol', 'mana_symbol'] as const
export type IconFieldId = (typeof ICON_FIELD_IDS)[number]

export type FieldId = TextFieldId | IconFieldId

/** The id of the built-in layout, Classic (built per template, never stored). */
export const CLASSIC_ID = 'classic'

export const ALIGNS = ['left', 'center', 'right'] as const
export type Align = (typeof ALIGNS)[number]
export const VALIGNS = ['top', 'middle', 'bottom'] as const
export type Valign = (typeof VALIGNS)[number]
export const OVERFLOWS = ['shrink', 'fit', 'truncate', 'wrap', 'hide'] as const
export type Overflow = (typeof OVERFLOWS)[number]

export interface Condition {
  field: FieldId
  present: boolean
}

interface BlockBase {
  id: string
  x: number
  y: number
  w: number
  h: number
  align: Align
  valign: Valign
  showWhen: Condition[]
  locked: boolean
}

export interface TextBlock extends BlockBase {
  type: 'text'
  text: string
  fallbacks: string[]
  font: FontId
  size: number
  minSize: number
  uppercase: boolean
  overflow: Overflow
  lineHeight: number
  avoid: boolean
}

export interface IconBlock extends BlockBase {
  type: 'icon'
  source: IconFieldId
}

export type Block = TextBlock | IconBlock

export interface LabelLayout {
  version: 1
  id: string
  name: string
  gap: number
  blocks: Block[]
}

/** The template measurements a layout is planned against (points). */
export interface LabelGeometry {
  label_width: number
  label_height: number
  label_margin_x: number
  label_margin_y: number
}

/** A line of text: label-local points, origin top-left, y down; `baseline` is its y. */
export interface TextOp {
  kind: 'text'
  blockId: string
  font: FontId
  size: number
  text: string
  x: number
  baseline: number
}

/** An icon drawn at (x, y) top-left, w × h after scaling by `scale`. */
export interface IconOp {
  kind: 'icon'
  blockId: string
  source: IconFieldId
  x: number
  y: number
  w: number
  h: number
  scale: number
}

export type DrawOp = TextOp | IconOp

/** Text field values for one label; a missing field is empty. */
export type LabelValues = Partial<Record<TextFieldId, string>>

/** Intrinsic [width, height] of each icon that will print (missing: no icon). */
export type IconSizes = Partial<Record<IconFieldId, readonly [number, number]>>

export type LabelViewMode = 'sets' | 'types'

/** One label's data, as the backend's PDF generator receives it. */
export interface LabelItem {
  name?: string | null
  code?: string | null
  released_at?: string | null
  set_type?: string | null
  card_count?: number | null
  rarity?: string | null
  letter?: string | null
  divider_color?: string | null
  divider_type?: string | null
  type?: string | null
  color?: string | null
}
```

- [ ] **Step 2: Write the failing template and field tests**

`frontend/src/utils/layoutEngine/__tests__/template.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { formatDate, parseTemplate, resolveTemplate } from '../template'

describe('parseTemplate', () => {
  it('splits literals and tokens', () => {
    expect(parseTemplate('{code} - {released:MMM yyyy}')).toEqual([
      { field: 'code', fmt: null },
      ' - ',
      { field: 'released', fmt: 'MMM yyyy' },
    ])
  })

  it.each([
    ['{nope}', 'Unknown field {nope}'],
    ['{set_symbol}', 'Unknown field {set_symbol}'],
    ['{code:yyyy}', '{code} takes no format'],
    ['{released:' + 'y'.repeat(21) + '}', 'Date format too long'],
    ['a } b', "Unmatched brace in 'a } b'"],
    ['{code', "Unmatched brace in '{code'"],
  ])('rejects %s', (template, message) => {
    expect(() => parseTemplate(template)).toThrow(message)
  })
})

describe('formatDate', () => {
  it.each([
    ['MMMM yyyy', 'September 2024'],
    ['MMM yy', 'Sep 24'],
    ['dd.MM.yyyy', '05.09.2024'],
    ['yyyy', '2024'],
  ])('%s', (fmt, expected) => {
    expect(formatDate('2024-09-05', fmt)).toBe(expected)
  })

  it('keeps an unparsable date as it is', () => {
    expect(formatDate('1993', 'MMMM yyyy')).toBe('1993')
  })
})

describe('resolveTemplate', () => {
  it('fills tokens, defaulting the date format', () => {
    const parts = parseTemplate('{code} - {released}')
    expect(resolveTemplate(parts, { code: 'DSK', released: '2024-09-27' })).toBe(
      'DSK - September 2024'
    )
  })

  it('is null when every token is empty', () => {
    expect(resolveTemplate(parseTemplate('{rarity} ({rarity_code})'), {})).toBeNull()
  })

  it('prints literal-only text', () => {
    expect(resolveTemplate(parseTemplate('Hello'), {})).toBe('Hello')
  })

  it('cuts to the limit in code points', () => {
    expect(resolveTemplate(parseTemplate('😀😀😀{code}'), { code: 'AB' }, 4)).toBe('😀😀😀A')
  })
})
```

`frontend/src/utils/layoutEngine/__tests__/fields.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { abbreviateSetName, labelFields, manaColor, rarityKey } from '../fields'

const set = {
  name: 'Duskmourn: House of Horror',
  code: 'dsk',
  released_at: '2024-09-27',
  set_type: 'draft_innovation',
  card_count: 286,
}

describe('labelFields', () => {
  it('fills a set label like the backend', () => {
    expect(labelFields(set, 'sets')).toEqual({
      name: 'Duskmourn: House of Horror',
      short_name: 'Duskmourn: House of Horror',
      code: 'DSK',
      released: '2024-09-27',
      set_type: 'Draft Innovation',
      card_count: '286',
      rarity: '',
      rarity_code: '',
      letter: '',
      divider_color: '',
      divider_type: '',
      card_type: '',
      color: '',
    })
  })

  it('fills rarity dividers', () => {
    const values = labelFields({ ...set, rarity: 'mythic' }, 'sets')
    expect([values.rarity, values.rarity_code]).toEqual(['Mythic', 'M'])
  })

  it('fills only the type fields on the Types tab', () => {
    const values = labelFields({ type: 'Creature', color: 'White' }, 'types')
    expect(values.card_type).toBe('Creature')
    expect(values.color).toBe('White')
    expect(values.name).toBe('')
  })
})

describe('abbreviateSetName', () => {
  it('uses the abbreviation map, then cuts long names', () => {
    expect(abbreviateSetName('Adventures in the Forgotten Realms')).toBe('Forgotten Realms')
    expect(abbreviateSetName('The Extremely Long Fictional Set Name Of Testing')).toBe(
      'The Extremely Long Fictional ...'
    )
  })
})

describe('rarityKey and manaColor', () => {
  it('reads the rarity on the sets view only', () => {
    expect(rarityKey({ rarity: 'rare' }, 'sets')).toBe('rare')
    expect(rarityKey({ rarity: 'rare' }, 'types')).toBeNull()
    expect(rarityKey({ rarity: 'shiny' }, 'sets')).toBeNull()
  })

  it('takes the colour or divider colour', () => {
    expect(manaColor({ color: 'Blue' }, 'types')).toBe('Blue')
    expect(manaColor({ divider_color: 'Red' }, 'sets')).toBe('Red')
    expect(manaColor({}, 'sets')).toBeNull()
  })
})
```

Run: `cd frontend && bun run test src/utils/layoutEngine`
Expected: FAIL (modules missing).

- [ ] **Step 3: Implement `template.ts`**

```ts
import {
  ICON_FIELD_IDS,
  TEXT_FIELD_IDS,
  type IconFieldId,
  type LabelValues,
  type TextFieldId,
} from '../../types/labelLayout'

export const DEFAULT_DATE_FORMAT = 'MMMM yyyy'
export const MAX_DATE_FORMAT_LENGTH = 20

const TOKEN = /\{([a-z_]+)(?::([^{}]*))?\}/g
const DATE_PART = /yyyy|yy|MMMM|MMM|MM|dd/g
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export interface Token {
  field: TextFieldId
  fmt: string | null
}

export function isTextField(id: string): id is TextFieldId {
  return (TEXT_FIELD_IDS as readonly string[]).includes(id)
}

export function isIconField(id: string): id is IconFieldId {
  return (ICON_FIELD_IDS as readonly string[]).includes(id)
}

/** Python's repr of a str for the messages the backend writes (single-quoted). */
function pyRepr(text: string): string {
  return text.includes("'") && !text.includes('"')
    ? `"${text}"`
    : `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

function literal(text: string, template: string): string {
  if (text.includes('{') || text.includes('}')) {
    throw new Error(`Unmatched brace in ${pyRepr(template)}`)
  }
  return text
}

/** Split a template into literal strings and tokens; throws if it is malformed. */
export function parseTemplate(text: string): (string | Token)[] {
  const parts: (string | Token)[] = []
  let position = 0
  for (const match of text.matchAll(TOKEN)) {
    const before = literal(text.slice(position, match.index), text)
    if (before) parts.push(before)
    const field = match[1]
    const fmt = match[2] ?? null
    if (!isTextField(field)) throw new Error(`Unknown field {${field}}`)
    if (fmt !== null && field !== 'released') throw new Error(`{${field}} takes no format`)
    if (fmt !== null && Array.from(fmt).length > MAX_DATE_FORMAT_LENGTH) {
      throw new Error('Date format too long')
    }
    parts.push({ field, fmt })
    position = match.index + match[0].length
  }
  const tail = literal(text.slice(position), text)
  if (tail) parts.push(tail)
  return parts
}

/** A `YYYY-MM-DD` date in `fmt`; anything that doesn't parse is returned as it is. */
export function formatDate(raw: string, fmt: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  const month = match ? Number(match[2]) : 0
  const day = match ? Number(match[3]) : 0
  if (!match || month < 1 || month > 12 || day < 1 || day > 31) return raw
  const [, year, mm, dd] = match
  return fmt.replace(DATE_PART, part => {
    switch (part) {
      case 'yyyy':
        return year
      case 'yy':
        return year.slice(2)
      case 'MMMM':
        return MONTHS[month - 1]
      case 'MMM':
        return MONTHS[month - 1].slice(0, 3)
      case 'MM':
        return mm
      default:
        return dd
    }
  })
}

/**
 * The text a template prints, or null when it has tokens and all are empty.
 * `limit` cuts the result to that many code points.
 */
export function resolveTemplate(
  parts: (string | Token)[],
  values: LabelValues,
  limit?: number
): string | null {
  let tokens = 0
  let filled = 0
  let out = ''
  for (const part of parts) {
    if (typeof part === 'string') {
      out += part
      continue
    }
    tokens += 1
    let value = values[part.field] ?? ''
    if (value && part.field === 'released') {
      value = formatDate(value, part.fmt || DEFAULT_DATE_FORMAT)
    }
    if (value) filled += 1
    out += value
  }
  if (tokens > 0 && filled === 0) return null
  return limit === undefined ? out : Array.from(out).slice(0, limit).join('')
}
```

**Before moving on, compare `formatDate` and `resolveTemplate` with `backend/src/label_layouts/fields.py` (`format_date`, lines 110–127; `resolve_template`, lines 128–155) and make the TypeScript do exactly what the Python does** — in particular how Python decides a date "parses" (it may use `datetime.strptime`, which also rejects e.g. `2024-02-31`; reproduce the same rule, e.g. by checking the day against the month's length), what an empty format string means, and whether the Python stops collecting text early at the limit. Add a test for every rule you had to adjust, with the value the Python gives (run it: `cd backend && uv run python -c "from src.label_layouts.fields import format_date; print(repr(format_date('2024-02-31', 'yyyy')))"`).

- [ ] **Step 4: Implement `fields.ts`**

```ts
import labelFieldData from '../../data/label-fields.json'
import { RARITIES } from '../../constants/rarities'
import type { Rarity } from '../../types'
import {
  TEXT_FIELD_IDS,
  type LabelItem,
  type LabelViewMode,
  type TextFieldId,
} from '../../types/labelLayout'

const ABBREVIATIONS: Record<string, string> = labelFieldData.abbreviations
const MAX_SET_NAME_LENGTH: number = labelFieldData.maxSetNameLength

/** The backend's `abbreviate_set_name`: the map's short name, else cut to the maximum. */
export function abbreviateSetName(name: string): string {
  if (Object.hasOwn(ABBREVIATIONS, name)) return ABBREVIATIONS[name]
  const chars = Array.from(name)
  if (chars.length > MAX_SET_NAME_LENGTH) {
    return chars.slice(0, MAX_SET_NAME_LENGTH - 3).join('') + '...'
  }
  return name
}

/** Python's `str.title()` for set types: each run of letters capitalised. */
function title(text: string): string {
  return text.replace(/\p{L}+/gu, word => word[0].toUpperCase() + word.slice(1).toLowerCase())
}

export function rarityKey(item: LabelItem, viewMode: LabelViewMode): Rarity | null {
  const rarity = viewMode === 'sets' ? item.rarity : null
  return RARITIES.find(r => r.id === rarity)?.id ?? null
}

export function manaColor(item: LabelItem, viewMode: LabelViewMode): string | null {
  const color = viewMode === 'types' ? item.color : item.divider_color
  return color || null
}

/** Every text field's value for one label (empty when it doesn't apply). */
export function labelFields(item: LabelItem, viewMode: LabelViewMode): Record<TextFieldId, string> {
  const values = Object.fromEntries(TEXT_FIELD_IDS.map(id => [id, ''])) as Record<
    TextFieldId,
    string
  >
  if (viewMode === 'types') {
    values.card_type = item.type || item.name || ''
    values.color = item.color || ''
    return values
  }
  const name = item.name || ''
  values.name = name
  values.short_name = name ? abbreviateSetName(name) : ''
  values.code = (item.code || '').toUpperCase()
  values.released = item.released_at || ''
  values.set_type = title((item.set_type || '').replace(/_/g, ' '))
  if (typeof item.card_count === 'number' && Number.isInteger(item.card_count)) {
    values.card_count = String(item.card_count)
  }
  const rarity = rarityKey(item, viewMode)
  if (rarity) {
    const label = RARITIES.find(r => r.id === rarity)!.label
    values.rarity = label
    values.rarity_code = label[0]
  }
  values.letter = item.letter || ''
  values.divider_color = item.divider_color || ''
  values.divider_type = item.divider_type || ''
  return values
}
```

(`Object.hasOwn` needs `lib` ES2022: if `tsc` rejects it, use `Object.prototype.hasOwnProperty.call(ABBREVIATIONS, name)`.)

- [ ] **Step 5: Pin the id lists to the backend**

Append to `frontend/src/__tests__/labelLayoutContract.test.ts`:

```ts
import { FONT_IDS, ICON_FIELD_IDS, TEXT_FIELD_IDS } from '../types/labelLayout'
import { MAX_DATE_FORMAT_LENGTH } from '../utils/layoutEngine/template'

describe('label layout ids match the backend', () => {
  const data = JSON.parse(readFileSync(frontend('src/data/label-fields.json'), 'utf8')) as {
    textFields: string[]
    iconFields: string[]
    limits: Record<string, number>
  }
  const metrics = JSON.parse(readFileSync(frontend('src/data/font-metrics.json'), 'utf8')) as object

  it('lists the same fields and fonts', () => {
    expect([...TEXT_FIELD_IDS].sort()).toEqual(data.textFields)
    expect([...ICON_FIELD_IDS].sort()).toEqual(data.iconFields)
    expect([...FONT_IDS].sort()).toEqual(Object.keys(metrics).sort())
  })

  it('uses the same date format limit', () => {
    expect(MAX_DATE_FORMAT_LENGTH).toBe(data.limits.maxDateFormatLength)
  })
})
```

(move the new `import` lines up to the file's other imports.)

- [ ] **Step 6: Run and commit**

Run: `cd frontend && bun run test src/utils/layoutEngine src/__tests__/labelLayoutContract.test.ts && bun run lint && bunx tsc --noEmit`
Expected: PASS, clean.

```bash
git add frontend/src/types/labelLayout.ts frontend/src/utils/layoutEngine frontend/src/__tests__/labelLayoutContract.test.ts
git commit -m "feat(frontend): label layout types and template fields"
```

---

### Task 4: Text measuring and fitting

**Files:**
- Create: `frontend/src/utils/layoutEngine/fonts.ts`, `frontend/src/utils/layoutEngine/textFit.ts`
- Test: `frontend/src/utils/layoutEngine/__tests__/textFit.test.ts`

**Interfaces:**
- Consumes: `src/data/font-metrics.json` (Task 2), `FontId`, `Overflow` (Task 3).
- Produces (fonts.ts): `interface FontMetrics { ascent: number; descent: number; capHeight: number }` (fractions of the size, descent negative), `fontMetrics(font: FontId): FontMetrics`, `charAdvances(text: string, font: FontId): number[]` (one per code point, 1/1000 em, `defaultWidth` when missing), `stringWidth(text: string, font: FontId, size: number): number` (`0.001 * size * Σ advances`, in that operation order).
- Produces (textFit.ts): `ELLIPSIS = '...'`, `interface FittedText { lines: string[]; size: number; widths: number[] }`, `truncate(text: string, font: FontId, size: number, maxWidth: number): string`, `wrapLines(text: string, font: FontId, size: number, maxWidth: number): string[]`, `fitText(candidates: string[], font: FontId, size: number, minSize: number, overflow: Overflow, lineHeight: number, width: number, height: number): FittedText`.

- [ ] **Step 1: Write the failing tests** (expected values computed by the backend)

`frontend/src/utils/layoutEngine/__tests__/textFit.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { stringWidth } from '../fonts'
import { fitText, truncate, wrapLines } from '../textFit'

describe('stringWidth', () => {
  it('sums the advance widths like ReportLab', () => {
    expect(stringWidth('Duskmourn: House of Horror', 'EBGaramondBold', 11)).toBeCloseTo(138.611, 9)
  })

  it('measures code points missing from the table with the default width', () => {
    expect(stringWidth('Ж日😀', 'InterRegular', 10)).toBeCloseTo(22.724609375, 9)
  })
})

describe('truncate', () => {
  it('keeps the longest prefix that fits with the ellipsis', () => {
    expect(truncate('Duskmourn: House of Horror', 'EBGaramondBold', 11, 80)).toBe('Duskmourn: H...')
  })

  it('returns the ellipsis alone when nothing fits', () => {
    expect(truncate('W', 'EBGaramondBold', 20, 5)).toBe('...')
  })
})

describe('wrapLines', () => {
  it('wraps greedily on whitespace', () => {
    expect(wrapLines('Secrets of Strixhaven', 'SourceSansProRegular', 10, 50)).toEqual([
      'Secrets of',
      'Strixhaven',
    ])
  })
})

describe('fitText', () => {
  it('takes the first fallback that fits at size', () => {
    const fitted = fitText(
      ['Duskmourn: House of Horror', 'Duskmourn'],
      'EBGaramondBold',
      14,
      6,
      'shrink',
      1.2,
      100,
      30
    )
    expect(fitted.lines).toEqual(['Duskmourn'])
    expect(fitted.size).toBe(14)
    expect(fitted.widths[0]).toBeCloseTo(70.896, 9)
  })

  it('shrinks in 0.5 pt steps', () => {
    const fitted = fitText(['Duskmourn: House of Horror'], 'EBGaramondBold', 14, 6, 'shrink', 1.2, 100, 30)
    expect(fitted).toMatchObject({ lines: ['Duskmourn: House of Horror'], size: 7.5 })
  })

  it('fits to the box', () => {
    expect(fitText(['R'], 'OswaldRegular', 10, 4, 'fit', 1.2, 30, 40)).toMatchObject({
      lines: ['R'],
      size: 26.5,
    })
  })

  it('wraps and marks the cut', () => {
    expect(
      fitText(['Secrets of Strixhaven Mystical Archive'], 'SourceSansProRegular', 10, 4, 'wrap', 1.2, 60, 25)
        .lines
    ).toEqual(['Secrets of', 'Strixhaven...'])
  })

  it('hides what does not fit', () => {
    expect(fitText(['WW'], 'EBGaramondBold', 20, 4, 'hide', 1.2, 10, 30).lines).toEqual([])
  })
})
```

Run: `cd frontend && bun run test src/utils/layoutEngine/__tests__/textFit.test.ts`
Expected: FAIL (modules missing).

- [ ] **Step 2: Implement `fonts.ts`**

```ts
import metricsTable from '../../data/font-metrics.json'
import type { FontId } from '../../types/labelLayout'

interface FontEntry {
  ascent: number
  descent: number
  capHeight: number
  defaultWidth: number
  widths: Record<string, number>
}

const TABLE = metricsTable as Record<FontId, FontEntry>

export interface FontMetrics {
  ascent: number
  descent: number
  capHeight: number
}

export function fontMetrics(font: FontId): FontMetrics {
  const { ascent, descent, capHeight } = TABLE[font]
  return { ascent, descent, capHeight }
}

/** Each code point's advance in 1/1000 em: the terms ReportLab's stringWidth sums. */
export function charAdvances(text: string, font: FontId): number[] {
  const { widths, defaultWidth } = TABLE[font]
  return Array.from(text, char => widths[String(char.codePointAt(0))] ?? defaultWidth)
}

/** Advance width in points: ReportLab's `0.001 * size * sum`, no kerning. */
export function stringWidth(text: string, font: FontId, size: number): number {
  return 0.001 * size * charAdvances(text, font).reduce((sum, advance) => sum + advance, 0)
}
```

- [ ] **Step 3: Port `textFit.ts` from `backend/src/label_layouts/text_fit.py`**

Port the whole module function for function (`_width`, `_Measured`, `_Font`, `_truncate`, `truncate`, `_wrap`, `wrap_lines`, `_sizes_down`, `_line_height`, `fit_text`, `_fit_wrap`, and any helper they use), keeping names in camelCase and the exported signatures above. Rules:
- Same arithmetic in the same order (`0.001 * size * advance`; prefix sums by accumulating left to right; `Math.floor(x / SIZE_STEP + EPS) * SIZE_STEP` for `math.floor(...)`), same constants (`SIZE_STEP = 0.5`, `MAX_FIT_SIZE = 72`, `EPS = 1e-6`), same comparisons (`<=` stays `<=`).
- Code points everywhere the Python indexes or slices a `str` (`text[:k]` → `Array.from(text).slice(0, k).join('')`; `len(s)` → `Array.from(s).length`). Keep an array of code points next to each measured string rather than re-splitting.
- `_WORD = re.compile(r"\S+")` → match runs of characters NOT in the Python whitespace set from Global Constraints: `/[^\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g`.
- `FittedText` is `{ lines: string[]; size: number; widths: number[] }` (arrays, not tuples).
- No caching across calls is needed beyond what the Python does.

- [ ] **Step 4: Run and commit**

Run: `cd frontend && bun run test src/utils/layoutEngine && bun run lint && bunx tsc --noEmit`
Expected: PASS, clean. (Full parity is proven by Task 5's fixtures; these tests pin the basics.)

```bash
git add frontend/src/utils/layoutEngine/fonts.ts frontend/src/utils/layoutEngine/textFit.ts frontend/src/utils/layoutEngine/__tests__/textFit.test.ts
git commit -m "feat(frontend): measure and fit label text like the backend"
```

---

### Task 5: Planner, proven on the backend's planner cases

**Files:**
- Create: `frontend/src/utils/layoutEngine/planner.ts`, `frontend/src/utils/layoutEngine/index.ts`
- Create: `frontend/src/utils/layoutEngine/__tests__/fixtures.ts` (reads the backend fixtures)
- Test: `frontend/src/utils/layoutEngine/__tests__/planner.test.ts`

**Interfaces:**
- Consumes: `fitText` (Task 4), `fontMetrics` (Task 4), `parseTemplate`, `resolveTemplate`, `isTextField` (Task 3), types (Task 3). Limit `MAX_RESOLVED_TEXT_LENGTH = 200`.
- Produces: `planLabel(layout: LabelLayout, width: number, height: number, values: LabelValues, iconSizes: IconSizes): DrawOp[]` — bottom of the stack first; `index.ts` re-exports `planLabel`, `fitText`, `truncate`, `wrapLines`, `stringWidth`, `fontMetrics`, `labelFields`, `abbreviateSetName`, `rarityKey`, `manaColor`, `parseTemplate`, `resolveTemplate`, `formatDate` (and, after Task 6, `classicLayout`).

- [ ] **Step 1: Fixture reader**

`frontend/src/utils/layoutEngine/__tests__/fixtures.ts`:

```ts
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { DrawOp, IconSizes, LabelLayout, LabelValues } from '../../../types/labelLayout'

/** A backend parity fixture from backend/tests/fixtures/label_layouts/. */
export function backendFixture<T>(name: string): T {
  const path = fileURLToPath(
    new URL(`../../../../../backend/tests/fixtures/label_layouts/${name}`, import.meta.url)
  )
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

export interface PlannerCase {
  name: string
  layout: LabelLayout
  width: number
  height: number
  values: LabelValues
  iconSizes: IconSizes
  ops: DrawOp[]
}

/** Assert `actual` equals `expected`, numbers within `tolerance`, with a path in the message. */
export function expectClose(actual: unknown, expected: unknown, tolerance: number, path = '$'): void {
  if (typeof expected === 'number') {
    if (typeof actual !== 'number' || !(Math.abs(actual - expected) <= tolerance)) {
      throw new Error(`${path}: ${String(actual)} != ${expected}`)
    }
    return
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      throw new Error(`${path}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
    }
    expected.forEach((item, i) => expectClose(actual[i], item, tolerance, `${path}[${i}]`))
    return
  }
  if (expected !== null && typeof expected === 'object') {
    if (actual === null || typeof actual !== 'object' || Array.isArray(actual)) {
      throw new Error(`${path}: ${JSON.stringify(actual)} is not an object`)
    }
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)])
    for (const key of keys) {
      expectClose(
        (actual as Record<string, unknown>)[key],
        (expected as Record<string, unknown>)[key],
        tolerance,
        `${path}.${key}`
      )
    }
    return
  }
  if (actual !== expected) {
    throw new Error(`${path}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`)
  }
}
```

- [ ] **Step 2: Write the failing parity test**

`frontend/src/utils/layoutEngine/__tests__/planner.test.ts`:

```ts
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { planLabel } from '../planner'
import { backendFixture, expectClose, type PlannerCase } from './fixtures'

const cases = backendFixture<PlannerCase[]>('planner-cases.json')

describe('planLabel matches the backend planner', () => {
  it('has cases', () => {
    expect(cases.length).toBeGreaterThan(50)
  })

  it.each(cases.map(c => [c.name, c] as const))('%s', (_name, c) => {
    const ops = planLabel(c.layout, c.width, c.height, c.values, c.iconSizes)
    expectClose(ops, c.ops, 0.001)
  })
})

describe('planLabel', () => {
  it('leaves out a missing icon and the blocks it alone would print', () => {
    const layout = backendFixture<PlannerCase[]>('planner-cases.json')[0].layout
    const ops = planLabel(layout, 189, 72, { short_name: 'Duskmourn', code: 'DSK' }, {})
    expect(ops.some(op => op.kind === 'icon')).toBe(false)
  })
})
```

Run: `cd frontend && bun run test src/utils/layoutEngine/__tests__/planner.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Port `planner.ts` from `backend/src/label_layouts/planner.py`**

Port `plan_label`, `_shown`, `_aligned`, `_place_icon`, `_free_span`, `_parsed` (a `Map` cache of parsed templates is fine), `_place_text` and `Rect`. Rules:
- Same order of work: walk the blocks from the top of the stack down (`for (let index = blocks.length - 1; index >= 0; index--)`), collect each block's rects, return the ops sorted by block index (bottom first), lines of one block in order.
- Ops are objects with `kind: 'text' | 'icon'` and camelCase keys (`blockId`), exactly the `TextOp` / `IconOp` types.
- A missing key in `values` means empty (`values[field] ?? ''`); icon presence is `iconSizes[source] !== undefined`.
- Uppercase with `toUpperCase()`, then cut to `MAX_RESOLVED_TEXT_LENGTH` code points, as the Python does (`candidate.upper()[:MAX]`).
- `max(pieces, key=lambda piece: (width, -start))` → pick the widest piece, the leftmost on equal width.
- Same arithmetic order as the Python everywhere (the fixtures are compared to 0.001 pt; a different order can still pass, but keep it identical).

Create `frontend/src/utils/layoutEngine/index.ts` with the re-exports listed under Interfaces.

- [ ] **Step 4: Run and commit**

Run: `cd frontend && bun run test src/utils/layoutEngine && bun run lint && bunx tsc --noEmit`
Expected: every planner case passes. If one fails, the message names the case and the path (`$[2].x`); compare with the Python line by line — do not loosen the tolerance or edit the fixture.

```bash
git add frontend/src/utils/layoutEngine
git commit -m "feat(frontend): plan labels like the backend, proven on its cases"
```

---

### Task 6: Classic builder, proven on the backend's Classic layouts

**Files:**
- Create: `frontend/src/utils/layoutEngine/classic.ts`
- Modify: `frontend/src/utils/layoutEngine/index.ts` (re-export `classicLayout`)
- Test: `frontend/src/utils/layoutEngine/__tests__/classic.test.ts`

**Interfaces:**
- Consumes: `fontMetrics` (Task 4), types (Task 3).
- Produces: `letterFontSize(labelHeight: number): number`, `classicLayout(template: LabelGeometry): LabelLayout` — never throws for positive sizes; returns a fully populated layout (every default property present), equal to the backend's `classic_layout(template).model_dump(mode="json")`.

- [ ] **Step 1: Write the failing parity test**

`frontend/src/utils/layoutEngine/__tests__/classic.test.ts`:

```ts
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { LabelGeometry, LabelLayout } from '../../../types/labelLayout'
import { classicLayout } from '../classic'
import { backendFixture, expectClose } from './fixtures'

const { templates, layouts } = backendFixture<{
  templates: Record<string, LabelGeometry>
  layouts: Record<string, LabelLayout>
}>('classic-layouts.json')

describe('classicLayout matches the backend', () => {
  it.each(Object.keys(templates))('%s', id => {
    expectClose(classicLayout(templates[id]), layouts[id], 1e-9)
  })
})

describe('classicLayout', () => {
  it.each([
    [1, 1, 5, 5],
    [45, 20, 7.2, 9.99],
    [2000, 2000, 2000, 2000],
    [60, 7.2, 0.01, 7.19],
  ])('stays valid on a %s × %s label with margins %s, %s', (w, h, mx, my) => {
    const layout = classicLayout({ label_width: w, label_height: h, label_margin_x: mx, label_margin_y: my })
    expect(layout.blocks.length).toBeGreaterThan(0)
    for (const block of layout.blocks) {
      expect(block.x + block.w).toBeLessThanOrEqual(1 + 1e-6)
      expect(block.y + block.h).toBeLessThanOrEqual(1 + 1e-6)
    }
  })
})
```

Run: `cd frontend && bun run test src/utils/layoutEngine/__tests__/classic.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 2: Port `classic.ts` from `backend/src/label_layouts/classic.py`**

Port `letter_font_size`, `classic_layout`, `_classic_blocks` and their inner helpers (`span_x`, `span_y`, `text_line`, `icon`, `letter`). Rules:
- Constants from `backend/src/config.py` / `classic.py`: `FONT_SIZE_ROW1 = 11`, `FONT_SIZE_ROW2 = 10`, `SET_SYMBOL_MAX_WIDTH = 30`, `LETTER_FONT_SCALE = 0.5`, `LETTER_MAX_FONT_SIZE = 40`, `LINE_GAP = 4`, `NARROW_LABEL_WIDTH = 60`, `MIN_FRACTION = 0.01`, `TITLE_FONT = 'EBGaramondBold'`, `SUBTITLE_FONT = 'SourceSansProRegular'` (check each against the Python and `config.py`; the parity test catches a wrong one).
- Build complete block objects with every property and the backend's default values (the fixture is `model_dump`, so every key is present: e.g. `locked: false`, `showWhen: []`, `fallbacks: []`, `uppercase: false`, `avoid: true`, `lineHeight: 1.2`).
- Key order doesn't matter (the comparison is by key); number values must match to 1e-9, so keep the Python's arithmetic order.
- Layout: `{ version: 1, id: CLASSIC_ID, name: 'Classic', gap, blocks }` as the Python builds it (`CLASSIC_ID` from `src/types/labelLayout.ts`).

- [ ] **Step 3: Run and commit**

Run: `cd frontend && bun run test src/utils/layoutEngine && bun run lint && bunx tsc --noEmit`
Expected: PASS for every template, clean.

```bash
git add frontend/src/utils/layoutEngine
git commit -m "feat(frontend): build Classic for any template like the backend"
```

---

### Task 7: Layout validation

**Files:**
- Create: `frontend/src/utils/layoutValidation.ts`
- Test: `frontend/src/utils/__tests__/layoutValidation.test.ts`
- Modify: `frontend/src/__tests__/labelLayoutContract.test.ts` (limits match the backend)

**Interfaces:**
- Consumes: `parseTemplate`, `isIconField`, `isTextField` (Task 3), type id lists (Task 3), `isRecord` (`src/utils/guards.ts`).
- Produces: `MAX_LAYOUT_JSON_LENGTH = 64_000`, `MAX_TEMPLATE_LENGTH = 200`, `MAX_NAME_LENGTH = 64`, `type LayoutResult = { ok: true; layout: LabelLayout } | { ok: false; error: string }`, `validateLayout(value: unknown): LayoutResult` (returns a complete layout with defaults filled in), `parseLayoutJson(raw: string): LayoutResult`.

- [ ] **Step 1: Write the failing tests**

`frontend/src/utils/__tests__/layoutValidation.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { parseLayoutJson, validateLayout } from '../layoutValidation'
import { classicLayout } from '../layoutEngine/classic'
import { LABEL_TEMPLATES } from '../../constants/templates'

const text = { id: 'a', type: 'text', x: 0, y: 0, w: 1, h: 0.5, text: '{code}', font: 'InterRegular', size: 12 }
const layout = (blocks: unknown[], extra: object = {}) => ({ version: 1, id: 'mine', name: 'Mine', blocks, ...extra })

function errorOf(value: unknown): string {
  const result = validateLayout(value)
  if (result.ok) throw new Error('expected an invalid layout')
  return result.error
}

describe('validateLayout', () => {
  it('fills in the defaults', () => {
    const result = validateLayout(layout([text, { id: 'i', type: 'icon', x: 0.8, y: 0, w: 0.2, h: 0.5, source: 'set_symbol' }]))
    expect(result).toEqual({
      ok: true,
      layout: {
        version: 1,
        id: 'mine',
        name: 'Mine',
        gap: 5,
        blocks: [
          { ...text, align: 'left', valign: 'top', showWhen: [], locked: false, fallbacks: [], minSize: 4, uppercase: false, overflow: 'shrink', lineHeight: 1.2, avoid: true },
          { id: 'i', type: 'icon', x: 0.8, y: 0, w: 0.2, h: 0.5, source: 'set_symbol', align: 'left', valign: 'top', showWhen: [], locked: false },
        ],
      },
    })
  })

  it('accepts Classic for every template', () => {
    for (const template of Object.values(LABEL_TEMPLATES)) {
      expect(validateLayout(classicLayout(template)).ok).toBe(true)
    }
  })

  it.each([
    [null, 'Not a label layout'],
    [{ ...layout([text]), extra: 1 }, 'Unknown property extra'],
    [layout([text], { version: 2 }), 'Unsupported layout version'],
    [layout([text], { id: '' }), 'Layout id must be 1 to 64 characters'],
    [layout([text], { name: 'x'.repeat(81) }), 'Layout name must be 1 to 80 characters'],
    [layout([text], { gap: 21 }), 'Gap must be from 0 to 20 pt'],
    [layout([]), 'A layout needs 1 to 40 blocks'],
    [layout(Array.from({ length: 41 }, (_, i) => ({ ...text, id: `b${i}` }))), 'A layout needs 1 to 40 blocks'],
    [layout([text, text]), 'Block ids must be unique'],
    [layout([{ ...text, type: 'shape' }]), "Block 1: type must be 'text' or 'icon'"],
    [layout([{ ...text, colour: 'red' }]), 'Block 1: unknown property colour'],
    [layout([{ ...text, id: '' }]), 'Block 1: id must be 1 to 40 characters'],
    [layout([{ ...text, x: 1 }]), 'Block 1: x must be at least 0 and less than 1'],
    [layout([{ ...text, w: 0 }]), 'Block 1: w must be more than 0 and at most 1'],
    [layout([{ ...text, x: 0.5, w: 0.6 }]), 'Block 1: runs off the label'],
    [layout([{ ...text, align: 'justify' }]), 'Block 1: align must be left, center or right'],
    [layout([{ ...text, valign: 'baseline' }]), 'Block 1: valign must be top, middle or bottom'],
    [layout([{ ...text, showWhen: Array(5).fill({ field: 'code', present: true }) }]), 'Block 1: showWhen must be a list of at most 4 conditions'],
    [layout([{ ...text, showWhen: [{ field: 'nope', present: true }] }]), 'Block 1: unknown field nope in showWhen'],
    [layout([{ ...text, showWhen: [{ field: 'code' }] }]), 'Block 1: each showWhen condition needs a field and present: true or false'],
    [layout([{ ...text, text: '' }]), 'Block 1: text must be 1 to 200 characters'],
    [layout([{ ...text, text: '{nope}' }]), 'Block 1: Unknown field {nope}'],
    [layout([{ ...text, fallbacks: ['{a}', 'b', 'c', 'd', 'e', 'f'] }]), 'Block 1: fallbacks must be a list of at most 5 templates'],
    [layout([{ ...text, fallbacks: ['ok', '{code:yy}'] }]), 'Block 1: fallback 2: {code} takes no format'],
    [layout([{ ...text, font: 'Comic' }]), 'Block 1: Unknown font Comic'],
    [layout([{ ...text, size: 73 }]), 'Block 1: size must be from 4 to 72 pt'],
    [layout([{ ...text, minSize: 3 }]), 'Block 1: minSize must be from 4 to 72 pt'],
    [layout([{ ...text, minSize: 13 }]), 'Block 1: minSize must not exceed size'],
    [layout([{ ...text, overflow: 'scroll' }]), 'Block 1: overflow must be shrink, fit, truncate, wrap or hide'],
    [layout([{ ...text, lineHeight: 0.9 }]), 'Block 1: lineHeight must be from 1 to 3'],
    [layout([{ ...text, uppercase: 'yes' }]), 'Block 1: uppercase must be true or false'],
    [layout([{ id: 'i', type: 'icon', x: 0, y: 0, w: 1, h: 1, source: 'logo' }]), 'Block 1: source must be set_symbol or mana_symbol'],
  ])('rejects %j', (value, message) => {
    expect(errorOf(value)).toBe(message)
  })

  it('cuts a long unknown name in the message', () => {
    expect(errorOf(layout([{ ...text, font: 'x'.repeat(500) }]))).toBe(`Block 1: Unknown font ${'x'.repeat(61)}...`)
  })

  it('rejects a layout whose JSON is too large', () => {
    const big = Array.from({ length: 40 }, (_, i) => ({ ...text, id: `b${i}`, text: '😀'.repeat(200), fallbacks: Array(5).fill('😀'.repeat(200)) }))
    expect(errorOf(layout(big))).toBe('Layout is too large')
  })
})

describe('parseLayoutJson', () => {
  it('parses and validates', () => {
    expect(parseLayoutJson(JSON.stringify(layout([text]))).ok).toBe(true)
  })

  it('explains bad JSON', () => {
    expect(parseLayoutJson('{')).toEqual({ ok: false, error: 'Not valid JSON' })
  })

  it('refuses oversized input before parsing', () => {
    expect(parseLayoutJson(' '.repeat(64_001))).toEqual({ ok: false, error: 'Layout is too large' })
  })
})
```

(`'😀'.repeat(200)` is 200 code points — a valid template — but 400 UTF-16 units; 40 blocks × 6 templates make a JSON string over 64,000 units. The frontend measures the JSON in UTF-16 units, which is never fewer than the backend's code points, so it is stricter, never looser.)

Run: `cd frontend && bun run test src/utils/__tests__/layoutValidation.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 2: Implement `layoutValidation.ts`**

```ts
import {
  ALIGNS,
  FONT_IDS,
  OVERFLOWS,
  VALIGNS,
  type Block,
  type Condition,
  type IconBlock,
  type LabelLayout,
  type TextBlock,
} from '../types/labelLayout'
import { isIconField, isTextField, parseTemplate } from './layoutEngine/template'
import { isRecord } from './guards'

export const MAX_LAYOUT_JSON_LENGTH = 64_000
export const MAX_TEMPLATE_LENGTH = 200
export const MAX_NAME_LENGTH = 64
const MAX_BLOCKS = 40
const MAX_FALLBACKS = 5
const MAX_CONDITIONS = 4
const EDGE_TOLERANCE = 1e-6

export type LayoutResult = { ok: true; layout: LabelLayout } | { ok: false; error: string }

class Invalid extends Error {}

function fail(message: string): never {
  throw new Invalid(message)
}

const length = (text: string) => Array.from(text).length

/** User text safe to show: control characters replaced, cut to `limit` code points. */
function clip(text: string, limit = MAX_NAME_LENGTH): string {
  // eslint-disable-next-line no-control-regex
  const chars = Array.from(text.replace(/[\u0000-\u001f\u007f-\u009f]/g, '?'))
  return chars.length <= limit ? chars.join('') : chars.slice(0, limit - 3).join('') + '...'
}

function onlyKeys(record: Record<string, unknown>, allowed: readonly string[], prefix: string) {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) fail(`${prefix}nknown property ${clip(key)}`)
  }
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function text(value: unknown, min: number, max: number, message: string): string {
  if (typeof value !== 'string' || length(value) < min || length(value) > max) fail(message)
  return value
}

function bool(value: unknown, fallback: boolean, key: string): boolean {
  if (value === undefined) return fallback
  if (typeof value !== 'boolean') fail(`${key} must be true or false`)
  return value
}

function choice<T extends string>(value: unknown, options: readonly T[], fallback: T, message: string): T {
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !(options as readonly string[]).includes(value)) fail(message)
  return value as T
}

function template(value: string, prefix = ''): void {
  try {
    parseTemplate(value)
  } catch (error) {
    fail(`${prefix}${error instanceof Error ? error.message : String(error)}`)
  }
}

const BASE_KEYS = ['id', 'type', 'x', 'y', 'w', 'h', 'align', 'valign', 'showWhen', 'locked']
const TEXT_KEYS = [...BASE_KEYS, 'text', 'fallbacks', 'font', 'size', 'minSize', 'uppercase', 'overflow', 'lineHeight', 'avoid']
const ICON_KEYS = [...BASE_KEYS, 'source']

function conditions(value: unknown): Condition[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > MAX_CONDITIONS) {
    fail(`showWhen must be a list of at most ${MAX_CONDITIONS} conditions`)
  }
  return value.map(entry => {
    if (!isRecord(entry) || typeof entry.field !== 'string' || typeof entry.present !== 'boolean') {
      fail('each showWhen condition needs a field and present: true or false')
    }
    onlyKeys(entry, ['field', 'present'], 'showWhen condition: u')
    const { field, present } = entry
    if (!isTextField(field) && !isIconField(field)) fail(`unknown field ${clip(field)} in showWhen`)
    return { field, present }
  })
}

function block(value: unknown): Block {
  if (!isRecord(value)) fail('not a block')
  if (value.type !== 'text' && value.type !== 'icon') fail("type must be 'text' or 'icon'")
  onlyKeys(value, value.type === 'text' ? TEXT_KEYS : ICON_KEYS, 'u')
  const id = text(value.id, 1, 40, 'id must be 1 to 40 characters')
  const [x, y] = (['x', 'y'] as const).map(key => {
    const v = value[key]
    if (!isNumber(v) || v < 0 || v >= 1) fail(`${key} must be at least 0 and less than 1`)
    return v
  })
  const [w, h] = (['w', 'h'] as const).map(key => {
    const v = value[key]
    if (!isNumber(v) || v <= 0 || v > 1) fail(`${key} must be more than 0 and at most 1`)
    return v
  })
  if (x + w > 1 + EDGE_TOLERANCE || y + h > 1 + EDGE_TOLERANCE) fail('runs off the label')
  const base = {
    id,
    x,
    y,
    w,
    h,
    align: choice(value.align, ALIGNS, 'left', 'align must be left, center or right'),
    valign: choice(value.valign, VALIGNS, 'top', 'valign must be top, middle or bottom'),
    showWhen: conditions(value.showWhen),
    locked: bool(value.locked, false, 'locked'),
  }
  if (value.type === 'icon') {
    if (value.source !== 'set_symbol' && value.source !== 'mana_symbol') {
      fail('source must be set_symbol or mana_symbol')
    }
    return { ...base, type: 'icon', source: value.source } satisfies IconBlock
  }
  const body = text(value.text, 1, MAX_TEMPLATE_LENGTH, `text must be 1 to ${MAX_TEMPLATE_LENGTH} characters`)
  template(body)
  const fallbacks = value.fallbacks ?? []
  if (!Array.isArray(fallbacks) || fallbacks.length > MAX_FALLBACKS) {
    fail(`fallbacks must be a list of at most ${MAX_FALLBACKS} templates`)
  }
  fallbacks.forEach((fallback: unknown, i) => {
    text(fallback, 1, MAX_TEMPLATE_LENGTH, `fallback ${i + 1} must be 1 to ${MAX_TEMPLATE_LENGTH} characters`)
    template(fallback as string, `fallback ${i + 1}: `)
  })
  if (typeof value.font !== 'string') fail('font must be a string')
  if (!(FONT_IDS as readonly string[]).includes(value.font)) fail(`Unknown font ${clip(value.font)}`)
  const size = value.size
  if (!isNumber(size) || size < 4 || size > 72) fail('size must be from 4 to 72 pt')
  const minSize = value.minSize ?? 4
  if (!isNumber(minSize) || minSize < 4 || minSize > 72) fail('minSize must be from 4 to 72 pt')
  if (minSize > size) fail('minSize must not exceed size')
  const lineHeight = value.lineHeight ?? 1.2
  if (!isNumber(lineHeight) || lineHeight < 1 || lineHeight > 3) fail('lineHeight must be from 1 to 3')
  return {
    ...base,
    type: 'text',
    text: body,
    fallbacks: fallbacks as string[],
    font: value.font as TextBlock['font'],
    size,
    minSize,
    uppercase: bool(value.uppercase, false, 'uppercase'),
    overflow: choice(value.overflow, OVERFLOWS, 'shrink', 'overflow must be shrink, fit, truncate, wrap or hide'),
    lineHeight,
    avoid: bool(value.avoid, true, 'avoid'),
  } satisfies TextBlock
}

function layoutOf(value: unknown): LabelLayout {
  if (!isRecord(value)) fail('Not a label layout')
  onlyKeys(value, ['version', 'id', 'name', 'gap', 'blocks'], 'U')
  if (value.version !== 1) fail('Unsupported layout version')
  const id = text(value.id, 1, 64, 'Layout id must be 1 to 64 characters')
  const name = text(value.name, 1, 80, 'Layout name must be 1 to 80 characters')
  const gap = value.gap ?? 5
  if (!isNumber(gap) || gap < 0 || gap > 20) fail('Gap must be from 0 to 20 pt')
  if (!Array.isArray(value.blocks) || value.blocks.length < 1 || value.blocks.length > MAX_BLOCKS) {
    fail(`A layout needs 1 to ${MAX_BLOCKS} blocks`)
  }
  const blocks = value.blocks.map((entry: unknown, i) => {
    try {
      return block(entry)
    } catch (error) {
      if (error instanceof Invalid) fail(`Block ${i + 1}: ${error.message}`)
      throw error
    }
  })
  if (new Set(blocks.map(b => b.id)).size !== blocks.length) fail('Block ids must be unique')
  const layout: LabelLayout = { version: 1, id, name, gap, blocks }
  if (JSON.stringify(layout).length > MAX_LAYOUT_JSON_LENGTH) fail('Layout is too large')
  return layout
}

/** The layout `value` describes, with defaults filled in, or the first problem with it. */
export function validateLayout(value: unknown): LayoutResult {
  try {
    return { ok: true, layout: layoutOf(value) }
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: error.message }
    throw error
  }
}

/** Parse and validate layout JSON (an imported file, say). */
export function parseLayoutJson(raw: string): LayoutResult {
  if (raw.length > MAX_LAYOUT_JSON_LENGTH) return { ok: false, error: 'Layout is too large' }
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'Not valid JSON' }
  }
  return validateLayout(value)
}
```

(The `onlyKeys` prefix trick — `'U'`/`'u'` + `'nknown property'` — gives "Unknown property …" at the layout level and "unknown property …" inside a block; keep the expected messages in the test exactly as written.)

- [ ] **Step 3: Pin the limits to the backend**

Append to the `label layout ids match the backend` describe block in `frontend/src/__tests__/labelLayoutContract.test.ts` (import the three constants from `'../utils/layoutValidation'` at the top):

```ts
  it('validates with the backend limits', () => {
    expect(MAX_LAYOUT_JSON_LENGTH).toBe(data.limits.maxLayoutJsonLength)
    expect(MAX_TEMPLATE_LENGTH).toBe(data.limits.maxTemplateLength)
    expect(MAX_NAME_LENGTH).toBe(data.limits.maxNameLength)
  })
```

- [ ] **Step 4: Prove backend parity on the fixtures**

Append to `frontend/src/utils/layoutEngine/__tests__/planner.test.ts`:

```ts
import { validateLayout } from '../../layoutValidation'

describe('every backend fixture layout is valid here', () => {
  it.each(cases.map(c => [c.name, c] as const))('%s', (_name, c) => {
    expect(validateLayout(c.layout)).toEqual({ ok: true, layout: c.layout })
  })
})
```

(move the import up.) This proves the validator accepts what the backend produces and fills defaults to the backend's values.

- [ ] **Step 5: Run and commit**

Run: `cd frontend && bun run test src/utils src/__tests__/labelLayoutContract.test.ts && bun run lint && bun run format && bunx tsc --noEmit`
Expected: PASS, clean (Prettier reflows the long test lines).

```bash
git add frontend/src/utils/layoutValidation.ts frontend/src/utils/__tests__/layoutValidation.test.ts frontend/src/utils/layoutEngine/__tests__/planner.test.ts frontend/src/__tests__/labelLayoutContract.test.ts
git commit -m "feat(frontend): validate label layouts like the backend"
```

---

### Task 8: Saved layouts in the browser

**Files:**
- Create: `frontend/src/hooks/useLabelLayouts.ts`
- Test: `frontend/src/hooks/__tests__/useLabelLayouts.test.ts`

**Interfaces:**
- Consumes: `validateLayout`, `parseLayoutJson`, `LayoutResult` (Task 7); `getStorageItem`, `setStorageItem`, `STORAGE_PREFIX` (`src/utils/localStorage.ts`); `CLASSIC_ID` (Task 3, `src/types/labelLayout.ts` — not from `classic.ts`, which would pull the font width table into the main bundle through `App`).
- Produces: `useLabelLayouts(): { layouts: LabelLayout[]; selectedId: string; selectedLayout: LabelLayout | null; select(id: string): void; saveLayout(layout: LabelLayout): void; importLayout(json: string): LayoutResult; deleteLayout(id: string): void }` — `selectedId` is `CLASSIC_ID` and `selectedLayout` null for Classic; `type LabelLayoutsApi = ReturnType<typeof useLabelLayouts>`.

- [ ] **Step 1: Write the failing tests**

`frontend/src/hooks/__tests__/useLabelLayouts.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useLabelLayouts } from '../useLabelLayouts'

const KEY = 'mtg-label-label-layouts'
const json = (id = 'mine', name = 'Mine') =>
  JSON.stringify({
    version: 1,
    id,
    name,
    blocks: [{ id: 'a', type: 'text', x: 0, y: 0, w: 1, h: 0.5, text: '{code}', font: 'InterRegular', size: 12 }],
  })

describe('useLabelLayouts', () => {
  it('starts on Classic with nothing saved', () => {
    const { result } = renderHook(() => useLabelLayouts())
    expect(result.current.selectedId).toBe('classic')
    expect(result.current.selectedLayout).toBeNull()
    expect(result.current.layouts).toEqual([])
  })

  it('imports a layout under a new id and selects it', () => {
    const { result } = renderHook(() => useLabelLayouts())
    let outcome!: ReturnType<typeof result.current.importLayout>
    act(() => {
      outcome = result.current.importLayout(json())
    })
    expect(outcome.ok).toBe(true)
    expect(result.current.layouts).toHaveLength(1)
    expect(result.current.layouts[0].id).not.toBe('mine')
    expect(result.current.selectedLayout?.name).toBe('Mine')
    expect(JSON.parse(localStorage.getItem(KEY)!).selectedId).toBe(result.current.selectedId)
  })

  it('reports an invalid import and keeps the state', () => {
    const { result } = renderHook(() => useLabelLayouts())
    let outcome!: ReturnType<typeof result.current.importLayout>
    act(() => {
      outcome = result.current.importLayout('{"version":2}')
    })
    expect(outcome.ok).toBe(false)
    expect(result.current.layouts).toEqual([])
  })

  it('falls back to Classic when the selected layout is deleted', () => {
    const { result } = renderHook(() => useLabelLayouts())
    act(() => {
      result.current.importLayout(json())
    })
    const id = result.current.selectedId
    act(() => result.current.deleteLayout(id))
    expect(result.current.selectedId).toBe('classic')
    expect(result.current.layouts).toEqual([])
  })

  it('drops corrupt stored entries and an unknown selection', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ selectedId: 'gone', layouts: [JSON.parse(json('ok')), { version: 1, id: 'bad' }] })
    )
    const { result } = renderHook(() => useLabelLayouts())
    expect(result.current.layouts.map(l => l.id)).toEqual(['ok'])
    expect(result.current.selectedId).toBe('classic')
  })

  it('follows changes made in another tab', () => {
    const { result } = renderHook(() => useLabelLayouts())
    act(() => {
      localStorage.setItem(KEY, JSON.stringify({ selectedId: 'ok', layouts: [JSON.parse(json('ok'))] }))
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
    })
    expect(result.current.selectedLayout?.id).toBe('ok')
  })

  it('saves a new layout and replaces one with the same id', () => {
    const { result } = renderHook(() => useLabelLayouts())
    const layout = JSON.parse(json('x', 'First'))
    act(() => result.current.saveLayout({ ...layout, gap: 5, blocks: layout.blocks }))
    act(() => result.current.saveLayout({ ...result.current.layouts[0], name: 'Renamed' }))
    expect(result.current.layouts.map(l => l.name)).toEqual(['Renamed'])
  })
})
```

Run: `cd frontend && bun run test src/hooks/__tests__/useLabelLayouts.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 2: Implement `useLabelLayouts.ts`**

```ts
import { useCallback, useEffect, useState } from 'react'
import { CLASSIC_ID, type LabelLayout } from '../types/labelLayout'
import { getStorageItem, setStorageItem, STORAGE_PREFIX } from '../utils/localStorage'
import { isRecord } from '../utils/guards'
import { parseLayoutJson, validateLayout, type LayoutResult } from '../utils/layoutValidation'

const STORAGE_KEY = 'label-layouts'

interface StoredLayouts {
  selectedId: string
  layouts: LabelLayout[]
}

function readStored(): StoredLayouts {
  const stored = getStorageItem(STORAGE_KEY)
  const layouts: LabelLayout[] = []
  if (isRecord(stored) && Array.isArray(stored.layouts)) {
    // Keep every layout that still validates; one bad entry shouldn't cost the rest.
    for (const entry of stored.layouts) {
      const result = validateLayout(entry)
      if (result.ok && !layouts.some(l => l.id === result.layout.id)) layouts.push(result.layout)
    }
  }
  const selected = isRecord(stored) ? stored.selectedId : null
  const selectedId =
    typeof selected === 'string' && layouts.some(l => l.id === selected) ? selected : CLASSIC_ID
  return { selectedId, layouts }
}

/**
 * Saved label layouts and the one in use, in localStorage (shared by every tab).
 * Like useCustomTemplates, each change starts from what storage holds now, and the
 * state follows other tabs through the `storage` event. Classic is not stored: it is
 * built per template, and `selectedLayout` is null while it is in use.
 */
export function useLabelLayouts() {
  const [state, setState] = useState<StoredLayouts>(readStored)

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === `${STORAGE_PREFIX}${STORAGE_KEY}`) {
        setState(readStored())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const change = useCallback((apply: (current: StoredLayouts) => StoredLayouts) => {
    const next = apply(readStored())
    setStorageItem(STORAGE_KEY, next)
    setState(next)
  }, [])

  const select = useCallback(
    (id: string) =>
      change(current => ({
        ...current,
        selectedId: current.layouts.some(l => l.id === id) ? id : CLASSIC_ID,
      })),
    [change]
  )

  const saveLayout = useCallback(
    (layout: LabelLayout) =>
      change(current => ({
        ...current,
        layouts: current.layouts.some(l => l.id === layout.id)
          ? current.layouts.map(l => (l.id === layout.id ? layout : l))
          : [...current.layouts, layout],
      })),
    [change]
  )

  const importLayout = useCallback(
    (json: string): LayoutResult => {
      const result = parseLayoutJson(json)
      if (!result.ok) return result
      // A fresh id: importing the same file twice gives two layouts, never a clash.
      const layout = { ...result.layout, id: crypto.randomUUID() }
      change(current => ({ selectedId: layout.id, layouts: [...current.layouts, layout] }))
      return { ok: true, layout }
    },
    [change]
  )

  const deleteLayout = useCallback(
    (id: string) =>
      change(current => ({
        selectedId: current.selectedId === id ? CLASSIC_ID : current.selectedId,
        layouts: current.layouts.filter(l => l.id !== id),
      })),
    [change]
  )

  const selectedLayout = state.layouts.find(l => l.id === state.selectedId) ?? null
  return {
    layouts: state.layouts,
    selectedId: selectedLayout ? selectedLayout.id : CLASSIC_ID,
    selectedLayout,
    select,
    saveLayout,
    importLayout,
    deleteLayout,
  }
}

export type LabelLayoutsApi = ReturnType<typeof useLabelLayouts>
```

- [ ] **Step 3: Run and commit**

Run: `cd frontend && bun run test src/hooks && bun run lint && bun run format && bunx tsc --noEmit`
Expected: PASS, clean.

```bash
git add frontend/src/hooks/useLabelLayouts.ts frontend/src/hooks/__tests__/useLabelLayouts.test.ts
git commit -m "feat(frontend): keep label layouts in the browser"
```

---

### Task 9: `LabelRender` and label icons

**Files:**
- Create: `frontend/src/utils/labelIcons.ts`, `frontend/src/components/LabelRender/LabelRender.tsx`
- Test: `frontend/src/utils/__tests__/labelIcons.test.ts`, `frontend/src/components/LabelRender/LabelRender.test.tsx`

**Interfaces:**
- Consumes: `planLabel` (Task 5), types (Task 3).
- Produces (labelIcons.ts): `interface LabelIcon { uri: string; width: number; height: number }`, `type LabelIcons = Partial<Record<IconFieldId, LabelIcon>>`, `svgIntrinsicSize(svg: string): [number, number] | null`, `iconFromUri(uri: string): LabelIcon` (size from a `data:image/svg+xml` URI's viewBox/width/height, else `[1, 1]`), `manaIcon(color: string): LabelIcon | undefined` (`White`, `Blue`, `Black`, `Red`, `Green`, `Multicolor`, `Colorless`).
- Produces (LabelRender.tsx): `LabelRender({ layout, width, height, values, icons, scale, className }: { layout: LabelLayout; width: number; height: number; values: LabelValues; icons?: LabelIcons; scale: number; className?: string })` — an `<svg role="img" aria-label="Label preview">` of `width × scale` by `height × scale` px, `viewBox="0 0 width height"` (points), one `<text>` per text op at `(x, baseline)` in `font-family` = the font id, one `<image>` per icon op.

- [ ] **Step 1: Write the failing tests**

`frontend/src/utils/__tests__/labelIcons.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { iconFromUri, manaIcon, svgIntrinsicSize } from '../labelIcons'
import { svgDataUri } from '../../hooks/useSetIcons'

describe('svgIntrinsicSize', () => {
  it('reads the viewBox, then width and height', () => {
    expect(svgIntrinsicSize('<svg viewBox="0 0 54 100"></svg>')).toEqual([54, 100])
    expect(svgIntrinsicSize("<svg viewBox='-2 -2 30,20'></svg>")).toEqual([30, 20])
    expect(svgIntrinsicSize('<svg width="32px" height="16"></svg>')).toEqual([32, 16])
    expect(svgIntrinsicSize('<svg></svg>')).toBeNull()
  })
})

describe('iconFromUri', () => {
  it('sizes a data URI from its SVG', () => {
    expect(iconFromUri(svgDataUri('<svg viewBox="0 0 40 20"/>'))).toMatchObject({ width: 40, height: 20 })
  })

  it('treats any other URI as square', () => {
    expect(iconFromUri('https://svgs.scryfall.io/sets/dsk.svg')).toEqual({
      uri: 'https://svgs.scryfall.io/sets/dsk.svg',
      width: 1,
      height: 1,
    })
  })
})

describe('manaIcon', () => {
  it('maps colours to the bundled symbols', () => {
    expect(manaIcon('Multicolor')).toEqual({ uri: '/mana/mana_multicolor_PW.svg', width: 54, height: 100 })
    expect(manaIcon('White')).toEqual({ uri: '/mana/mana_white_W.svg', width: 100, height: 100 })
    expect(manaIcon('Purple')).toBeUndefined()
  })
})
```

`frontend/src/components/LabelRender/LabelRender.test.tsx`:

```tsx
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LabelRender } from './LabelRender'
import { classicLayout } from '../../utils/layoutEngine/classic'
import { LABEL_TEMPLATES } from '../../constants/templates'
import { labelFields } from '../../utils/layoutEngine/fields'

const template = LABEL_TEMPLATES.avery5160
const values = labelFields({ name: 'Duskmourn', code: 'dsk', released_at: '2024-09-27' }, 'sets')

describe('LabelRender', () => {
  it('draws the planned text in the planned fonts', () => {
    const { container } = render(
      <LabelRender layout={classicLayout(template)} width={189} height={72} values={values} scale={2} />
    )
    const svg = screen.getByRole('img', { name: 'Label preview' })
    expect(svg).toHaveAttribute('width', '378')
    expect(svg).toHaveAttribute('viewBox', '0 0 189 72')
    const texts = [...container.querySelectorAll('text')]
    expect(texts.map(t => t.textContent)).toEqual(['Duskmourn', 'DSK - September 2024'])
    expect(texts[0]).toHaveAttribute('font-family', 'EBGaramondBold')
    expect(Number(texts[0].getAttribute('x'))).toBeCloseTo(7.2, 6)
    expect(Number(texts[0].getAttribute('y'))).toBeCloseTo(19, 6)
  })

  it('draws an icon it is given', () => {
    const { container } = render(
      <LabelRender
        layout={classicLayout(template)}
        width={189}
        height={72}
        values={values}
        icons={{ set_symbol: { uri: 'data:image/svg+xml,x', width: 10, height: 10 } }}
        scale={1}
      />
    )
    const image = container.querySelector('image')!
    expect(image).toHaveAttribute('href', 'data:image/svg+xml,x')
    expect(Number(image.getAttribute('width'))).toBeCloseTo(25, 6)
  })
})
```

Run: `cd frontend && bun run test src/utils/__tests__/labelIcons.test.ts src/components/LabelRender`
Expected: FAIL (modules missing).

- [ ] **Step 2: Implement `labelIcons.ts`**

```ts
import type { IconFieldId } from '../types/labelLayout'

/** An icon a label can draw: where to load it and its intrinsic size (any unit). */
export interface LabelIcon {
  uri: string
  width: number
  height: number
}

export type LabelIcons = Partial<Record<IconFieldId, LabelIcon>>

const NUMBER = String.raw`-?[\d.]+(?:e-?\d+)?`

/** An SVG's intrinsic size: its viewBox's, else its width and height attributes. */
export function svgIntrinsicSize(svg: string): [number, number] | null {
  const viewBox = new RegExp(
    String.raw`viewBox\s*=\s*["']\s*${NUMBER}[\s,]+${NUMBER}[\s,]+(${NUMBER})[\s,]+(${NUMBER})\s*["']`
  ).exec(svg)
  const size = viewBox
    ? [Number(viewBox[1]), Number(viewBox[2])]
    : [/\swidth\s*=\s*["']([\d.]+)/, /\sheight\s*=\s*["']([\d.]+)/].map(re => Number(re.exec(svg)?.[1]))
  return size[0] > 0 && size[1] > 0 ? [size[0], size[1]] : null
}

/** A set icon from its URI: a `data:` SVG is sized from its markup; anything else is square. */
export function iconFromUri(uri: string): LabelIcon {
  const prefix = 'data:image/svg+xml,'
  const size = uri.startsWith(prefix) ? svgIntrinsicSize(decodeURIComponent(uri.slice(prefix.length))) : null
  return { uri, width: size?.[0] ?? 1, height: size?.[1] ?? 1 }
}

// The backend's cached Scryfall symbols (backend/static/images), bundled by
// `bun run layout:sync`; sizes are their viewBoxes.
const MANA: Record<string, [string, number, number]> = {
  White: ['mana_white_W.svg', 100, 100],
  Blue: ['mana_blue_U.svg', 100, 100],
  Black: ['mana_black_B.svg', 100, 100],
  Red: ['mana_red_R.svg', 100, 100],
  Green: ['mana_green_G.svg', 100, 100],
  Multicolor: ['mana_multicolor_PW.svg', 54, 100],
  Colorless: ['mana_colorless_C.svg', 100, 100],
}

export function manaIcon(color: string): LabelIcon | undefined {
  const entry = MANA[color]
  return entry && { uri: `/mana/${entry[0]}`, width: entry[1], height: entry[2] }
}
```

- [ ] **Step 3: Implement `LabelRender.tsx`**

```tsx
import { useMemo } from 'react'
import type { IconSizes, LabelLayout, LabelValues } from '../../types/labelLayout'
import { planLabel } from '../../utils/layoutEngine/planner'
import type { LabelIcons } from '../../utils/labelIcons'

interface LabelRenderProps {
  layout: LabelLayout
  /** Label size in points. */
  width: number
  height: number
  values: LabelValues
  icons?: LabelIcons
  /** Pixels per point. */
  scale: number
  className?: string
}

/**
 * One label as the PDF prints it: the layout planned with the backend's rules
 * and drawn as SVG in points. Text is black, in the bundled fonts, without kerning
 * (the PDF has none); only what prints is drawn.
 */
export function LabelRender({ layout, width, height, values, icons, scale, className }: LabelRenderProps) {
  const ops = useMemo(() => {
    const sizes: IconSizes = {}
    for (const [source, icon] of Object.entries(icons ?? {})) {
      if (icon) sizes[source as keyof IconSizes] = [icon.width, icon.height]
    }
    return planLabel(layout, width, height, values, sizes)
  }, [layout, width, height, values, icons])

  return (
    <svg
      role="img"
      aria-label="Label preview"
      width={width * scale}
      height={height * scale}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
    >
      {ops.map((op, i) =>
        op.kind === 'text' ? (
          <text
            key={`${op.blockId}-${i}`}
            x={op.x}
            y={op.baseline}
            fontFamily={op.font}
            fontSize={op.size}
            fill="#000"
            style={{ fontKerning: 'none', whiteSpace: 'pre' }}
          >
            {op.text}
          </text>
        ) : (
          <image
            key={`${op.blockId}-${i}`}
            href={icons?.[op.source]?.uri}
            x={op.x}
            y={op.y}
            width={op.w}
            height={op.h}
            preserveAspectRatio="none"
          />
        )
      )}
    </svg>
  )
}
```

- [ ] **Step 4: Run and commit**

Run: `cd frontend && bun run test src/utils src/components/LabelRender && bun run lint && bun run format && bunx tsc --noEmit`
Expected: PASS, clean.

```bash
git add frontend/src/utils/labelIcons.ts frontend/src/utils/__tests__/labelIcons.test.ts frontend/src/components/LabelRender
git commit -m "feat(frontend): draw a label from its layout"
```

---

### Task 10: Label Layout card in the template panel

**Files:**
- Create: `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.tsx`
- Test: `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.test.tsx`
- Modify: `frontend/src/utils/templateUtils.ts` (add `labelGeometry`), `frontend/src/utils/__tests__/templateUtils.test.ts`
- Modify: `frontend/src/components/TemplateCustomizer/TemplateCustomizer.tsx`, `frontend/src/App.tsx`

**Interfaces:**
- Consumes: `LabelLayoutsApi` (Task 8), `LabelRender`, `iconFromUri`, `LabelIcons` (Task 9), `classicLayout` (Task 6), `labelFields` (Task 3), `presetTemplate` (`constants/templates.ts`), `customTemplateToBackendFormat` (`utils/unitConversion.ts`), `SettingsCard`, `inputClasses` (TemplateCustomizer).
- Produces: `labelGeometry(templateId: string | null, useCustomTemplate: boolean, customTemplate: CustomTemplateDimensions | null): LabelGeometry`; `LabelLayoutPicker({ api, geometry, sample, sampleIconUri }: { api: LabelLayoutsApi; geometry: LabelGeometry; sample: LabelItem; sampleIconUri?: string })`; `TemplateCustomizer` gains optional props `labelLayoutsApi?: LabelLayoutsApi`, `layoutSample?: LabelItem`, `layoutSampleIconUri?: string` (the card renders only when `labelLayoutsApi` is given); `DEFAULT_LAYOUT_SAMPLE: LabelItem` exported from `LabelLayoutPicker.tsx`.

- [ ] **Step 1: `labelGeometry` (test first)**

Append to `frontend/src/utils/__tests__/templateUtils.test.ts`:

```ts
import { labelGeometry } from '../templateUtils'

describe('labelGeometry', () => {
  it('reads a preset', () => {
    expect(labelGeometry('avery5160', false, null)).toEqual({
      label_width: 189,
      label_height: 72,
      label_margin_x: 7.2,
      label_margin_y: 8,
    })
  })

  it('converts a custom template like the PDF request does', () => {
    const custom = {
      pageWidth: 8.5, pageHeight: 11, unit: 'in' as const, marginLeft: 0.5, marginTop: 0.5,
      columns: 3, rows: 10, horizontalGap: 0.125, verticalGap: 0, labelWidth: 2.625, labelHeight: 1,
    }
    expect(labelGeometry(null, true, custom)).toEqual({
      label_width: 189,
      label_height: 72,
      label_margin_x: 7.2,
      label_margin_y: 7.2,
    })
  })
})
```

(merge the import with the file's existing imports from `'../templateUtils'`, and add `describe`/`it`/`expect` to its vitest import if missing.)

Add to `frontend/src/utils/templateUtils.ts`:

```ts
import type { LabelGeometry } from '../types/labelLayout'
import { presetTemplate } from '../constants/templates'
import { customTemplateToBackendFormat } from './unitConversion'

/** The label size and inner margins (points) the PDF uses for this template choice. */
export function labelGeometry(
  templateId: string | null,
  useCustomTemplate: boolean,
  customTemplate: CustomTemplateDimensions | null
): LabelGeometry {
  const t =
    useCustomTemplate && customTemplate
      ? customTemplateToBackendFormat(customTemplate)
      : presetTemplate(templateId)
  return {
    label_width: t.label_width,
    label_height: t.label_height,
    label_margin_x: t.label_margin_x,
    label_margin_y: t.label_margin_y,
  }
}
```

(reuse imports the file already has; `CustomTemplateDimensions` is already imported there or comes from `'../types'`.)

- [ ] **Step 2: Write the failing picker tests**

`frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LabelLayoutPicker, DEFAULT_LAYOUT_SAMPLE } from './LabelLayoutPicker'
import { useLabelLayouts } from '../../hooks/useLabelLayouts'
import { labelGeometry } from '../../utils/templateUtils'

const geometry = labelGeometry('avery5160', false, null)
const layoutJson = JSON.stringify({
  version: 1,
  id: 'mine',
  name: 'Big code',
  blocks: [{ id: 'a', type: 'text', x: 0, y: 0, w: 1, h: 0.5, text: '[{code}]', font: 'InterRegular', size: 12 }],
})

function setup() {
  const hook = renderHook(() => useLabelLayouts())
  const view = render(<LabelLayoutPicker api={hook.result.current} geometry={geometry} sample={DEFAULT_LAYOUT_SAMPLE} />)
  const rerender = () =>
    view.rerender(<LabelLayoutPicker api={hook.result.current} geometry={geometry} sample={DEFAULT_LAYOUT_SAMPLE} />)
  return { hook, view, rerender }
}

describe('LabelLayoutPicker', () => {
  it('previews Classic by default', () => {
    const { view } = setup()
    expect(screen.getByLabelText('Label layout')).toHaveValue('classic')
    const texts = [...view.container.querySelectorAll('text')].map(t => t.textContent)
    expect(texts[0]).toBe('Duskmourn: House of Horror')
  })

  it('imports a layout from a file, selects it and previews it', async () => {
    const { hook, view, rerender } = setup()
    const file = new File([layoutJson], 'big-code.json', { type: 'application/json' })
    await userEvent.upload(screen.getByLabelText('Import layout file'), file)
    expect(hook.result.current.selectedLayout?.name).toBe('Big code')
    rerender()
    expect(screen.getByLabelText('Label layout')).toHaveDisplayValue('Big code')
    expect([...view.container.querySelectorAll('text')].map(t => t.textContent)).toEqual(['[DSK]'])
  })

  it('shows why an import was refused', async () => {
    setup()
    const file = new File(['{"version":1}'], 'bad.json', { type: 'application/json' })
    await userEvent.upload(screen.getByLabelText('Import layout file'), file)
    expect(await screen.findByRole('alert')).toHaveTextContent('Layout id must be 1 to 64 characters')
  })

  it('exports the selected layout as JSON', async () => {
    // jsdom has no object URLs.
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:x')
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() })
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Export' }))
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0]
    expect(JSON.parse(await blob.text())).toMatchObject({ version: 1, id: 'classic', name: 'Classic' })
  })

  it('deletes a saved layout after confirming', async () => {
    const { hook, rerender } = setup()
    await userEvent.upload(
      screen.getByLabelText('Import layout file'),
      new File([layoutJson], 'big-code.json', { type: 'application/json' })
    )
    rerender()
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
    expect(hook.result.current.layouts).toEqual([])
  })
})
```

Run: `cd frontend && bun run test src/components/LabelLayoutPicker`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement `LabelLayoutPicker.tsx`**

```tsx
import { useId, useMemo, useState } from 'react'
import { CLASSIC_ID, type LabelGeometry, type LabelItem } from '../../types/labelLayout'
import type { LabelLayoutsApi } from '../../hooks/useLabelLayouts'
import { classicLayout } from '../../utils/layoutEngine/classic'
import { labelFields } from '../../utils/layoutEngine/fields'
import { iconFromUri, type LabelIcons } from '../../utils/labelIcons'
import { LabelRender } from '../LabelRender/LabelRender'
import { SettingsCard } from '../TemplateCustomizer/SettingsCard'
import { inputClasses } from '../TemplateCustomizer/NumField'

/** The label previewed when no set is selected: a long name shows the fitting rules. */
export const DEFAULT_LAYOUT_SAMPLE: LabelItem = {
  name: 'Duskmourn: House of Horror',
  code: 'dsk',
  released_at: '2024-09-27',
  set_type: 'expansion',
}

const PREVIEW_WIDTH_PX = 280
const buttonClasses =
  'h-9 px-3 py-0 border border-mtg-border rounded text-sm text-mtg-text hover:bg-mtg-hover-bg transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

interface LabelLayoutPickerProps {
  api: LabelLayoutsApi
  geometry: LabelGeometry
  sample: LabelItem
  sampleIconUri?: string
}

/**
 * Pick the layout labels print with (Classic or a saved one), import and export
 * layouts as JSON, and preview a sample label with the current template.
 */
export function LabelLayoutPicker({ api, geometry, sample, sampleIconUri }: LabelLayoutPickerProps) {
  const selectId = useId()
  const [importError, setImportError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const layout = api.selectedLayout ?? classicLayout(geometry)
  const values = useMemo(() => labelFields(sample, 'sets'), [sample])
  const icons = useMemo<LabelIcons>(
    () => (sampleIconUri ? { set_symbol: iconFromUri(sampleIconUri) } : {}),
    [sampleIconUri]
  )
  const scale = PREVIEW_WIDTH_PX / geometry.label_width

  const handleImport = async (file: File | undefined) => {
    if (!file) return
    const result = api.importLayout(await file.text())
    setImportError(result.ok ? null : `Can't import ${file.name}: ${result.error}`)
  }

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(layout, null, 2) + '\n'], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${layout.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'layout'}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <SettingsCard
      title="Label Layout"
      icon={
        <>
          <rect x="3" y="6" width="18" height="12" rx="2" />
          <path d="M7 10h6M7 14h4" />
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <select
          id={selectId}
          aria-label="Label layout"
          value={api.selectedId}
          onChange={e => {
            setConfirmingDelete(false)
            api.select(e.target.value)
          }}
          className={inputClasses + ' flex-1 min-w-[160px]'}
        >
          <option value={CLASSIC_ID}>Classic</option>
          {api.layouts.map(l => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <label className={buttonClasses + ' flex items-center cursor-pointer'}>
          Import…
          <input
            type="file"
            accept=".json,application/json"
            aria-label="Import layout file"
            className="sr-only"
            onChange={e => {
              void handleImport(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        <button type="button" onClick={handleExport} className={buttonClasses}>
          Export
        </button>
        {api.selectedLayout &&
          (confirmingDelete ? (
            <>
              <button
                type="button"
                onClick={() => {
                  api.deleteLayout(api.selectedId)
                  setConfirmingDelete(false)
                }}
                className={buttonClasses + ' text-red-500'}
              >
                Confirm delete
              </button>
              <button type="button" onClick={() => setConfirmingDelete(false)} className={buttonClasses}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmingDelete(true)} className={buttonClasses}>
              Delete
            </button>
          ))}
      </div>
      {importError && (
        <p role="alert" className="mt-2 text-xs text-red-500">
          {importError}
        </p>
      )}
      <div className="mt-3 flex justify-center">
        <LabelRender
          layout={layout}
          width={geometry.label_width}
          height={geometry.label_height}
          values={values}
          icons={icons}
          scale={scale}
          className="bg-white border border-dashed border-gray-300"
        />
      </div>
      <p className="mt-2 text-xs text-mtg-text-muted">
        A sample label with this template. The PDF can differ slightly in letter spacing.
      </p>
    </SettingsCard>
  )
}
```

(If `inputClasses` isn't exported from `NumField.tsx` under that name, import it from wherever `TemplateCustomizer.tsx` gets it — it does `import { NumField, inputClasses } from './NumField'`.)

- [ ] **Step 4: Put the card in the template panel**

In `frontend/src/components/TemplateCustomizer/TemplateCustomizer.tsx`:
- Imports: add
  ```ts
  import type { LabelItem } from '../../types/labelLayout'
  import type { LabelLayoutsApi } from '../../hooks/useLabelLayouts'
  import { LabelLayoutPicker, DEFAULT_LAYOUT_SAMPLE } from '../LabelLayoutPicker/LabelLayoutPicker'
  import { labelGeometry } from '../../utils/templateUtils'
  ```
  (merge with the existing `../../utils/templateUtils` import.)
- Props interface: add
  ```ts
  /** Saved label layouts; the Label Layout card shows only when given. */
  labelLayoutsApi?: LabelLayoutsApi
  /** The label the layout preview shows, and its set icon. */
  layoutSample?: LabelItem
  layoutSampleIconUri?: string
  ```
  and destructure them in the component's parameters.
- Insert immediately before the line `          {/* Grid: controls + preview */}`:
  ```tsx
          {labelLayoutsApi && (
            <div className="mb-6">
              <LabelLayoutPicker
                api={labelLayoutsApi}
                geometry={labelGeometry(templateId, useCustomTemplate, template)}
                sample={layoutSample ?? DEFAULT_LAYOUT_SAMPLE}
                sampleIconUri={layoutSampleIconUri}
              />
            </div>
          )}
  ```
  (`template` is the `CustomTemplateDimensions` from `useTemplateEditor`, the one the page preview draws.)

- [ ] **Step 5: Wire it in `App.tsx`**

- Import `useLabelLayouts` from `'./hooks/useLabelLayouts'` and the type `LabelItem` from `'./types/labelLayout'`.
- Next to `const customTemplatesApi = useCustomTemplates()`, add `const labelLayoutsApi = useLabelLayouts()`.
- After the existing `sampleSet` memo, add:
  ```ts
  // The Label Layout card previews the first selected set (resolved against the
  // unfiltered list, like the Matrix sample) with its icon.
  const layoutSample = useMemo((): { item: LabelItem; iconUri?: string } | null => {
    const first = rawSets.find(s => s.id === selection.selectedSetIds[0])
    return first ? { item: first, iconUri: setIconsMap?.[first.id] ?? first.icon_svg_uri ?? undefined } : null
  }, [rawSets, selection.selectedSetIds, setIconsMap])
  ```
- Pass to `<TemplateCustomizer …>`:
  ```tsx
            labelLayoutsApi={labelLayoutsApi}
            layoutSample={layoutSample?.item}
            layoutSampleIconUri={layoutSample?.iconUri}
  ```

- [ ] **Step 6: Run and commit**

Run: `cd frontend && bun run test && bun run lint && bun run format && bunx tsc --noEmit`
Expected: PASS (the existing TemplateCustomizer tests still pass: the new props are optional), clean.

```bash
git add frontend/src/components/LabelLayoutPicker frontend/src/components/TemplateCustomizer/TemplateCustomizer.tsx frontend/src/App.tsx frontend/src/utils/templateUtils.ts frontend/src/utils/__tests__/templateUtils.test.ts
git commit -m "feat(frontend): pick, import, export and preview label layouts"
```

---

### Task 11: Send the chosen layout with the PDF request

**Files:**
- Modify: `frontend/src/api/client.ts`, `frontend/src/components/PDFGenerator/PDFGenerator.tsx`, `frontend/src/App.tsx`
- Test: `frontend/src/api/__tests__/client.layout.test.ts`, `frontend/src/components/PDFGenerator/PDFGenerator.test.tsx`

**Interfaces:**
- Consumes: `LabelLayout` (Task 3), `LabelLayoutsApi.selectedLayout` (Task 8).
- Produces: `generatePDF({ …, labelLayout?: LabelLayout | null })` appends form field `label_layout` = `JSON.stringify(labelLayout)` when given; `PDFGenerator` prop `labelLayout?: LabelLayout | null` (null/absent = Classic, no field sent).

- [ ] **Step 1: Write the failing tests**

`frontend/src/api/__tests__/client.layout.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { generatePDF } from '../client'
import type { LabelLayout } from '../../types/labelLayout'

const layout: LabelLayout = {
  version: 1,
  id: 'mine',
  name: 'Mine',
  gap: 5,
  blocks: [
    {
      id: 'a', type: 'text', x: 0, y: 0, w: 1, h: 0.5, align: 'left', valign: 'top', showWhen: [],
      locked: false, text: '{code}', fallbacks: [], font: 'InterRegular', size: 12, minSize: 4,
      uppercase: false, overflow: 'shrink', lineHeight: 1.2, avoid: true,
    },
  ],
}

function sentForm(): FormData {
  const fetchMock = vi.mocked(fetch)
  return fetchMock.mock.calls[0][1]!.body as FormData
}

describe('generatePDF label_layout', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends the layout as JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['%PDF']))))
    await generatePDF({ setIds: ['s1'], template: 'avery5160', placeholders: 0, viewMode: 'sets', labelLayout: layout })
    expect(JSON.parse(sentForm().get('label_layout') as string)).toEqual(layout)
  })

  it('sends nothing for Classic', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['%PDF']))))
    await generatePDF({ setIds: ['s1'], template: 'avery5160', placeholders: 0, viewMode: 'sets', labelLayout: null })
    expect(sentForm().has('label_layout')).toBe(false)
  })
})
```

In `frontend/src/components/PDFGenerator/PDFGenerator.test.tsx`, add a test in the style of its existing ones that renders `PDFGenerator` with `labelLayout={layout}` (the same `layout` object as above), clicks the PDF button and asserts the mocked `generatePDF` was called with `expect.objectContaining({ labelLayout: layout })` — read the file first and follow how it mocks `generatePDF` and renders (`__tests__/renderPDFGenerator.tsx`; extend that helper's props if it whitelists them).

Run: `cd frontend && bun run test src/api src/components/PDFGenerator`
Expected: FAIL.

- [ ] **Step 2: Implement**

`frontend/src/api/client.ts`:
- `import type { LabelLayout } from '../types/labelLayout'`
- In `GeneratePDFOptions` add:
  ```ts
  // The label layout to print with; absent or null prints Classic.
  labelLayout?: LabelLayout | null
  ```
- Destructure `labelLayout` in `generatePDF` and, after the `customTemplate` block, add:
  ```ts
  if (labelLayout) {
    formData.append('label_layout', JSON.stringify(labelLayout))
  }
  ```

`frontend/src/components/PDFGenerator/PDFGenerator.tsx`:
- `import type { LabelLayout } from '../../types/labelLayout'`
- Props: add `labelLayout?: LabelLayout | null` (documented `/** The layout labels print with; null or absent prints Classic. */`), destructure with default `labelLayout = null`.
- Add `labelLayout` as the last element of the `inputsKey` array (an error raised for one layout doesn't apply to another).
- Pass `labelLayout` in both branches of the `generatePDF(...)` call.

`frontend/src/App.tsx`: pass `labelLayout={labelLayoutsApi.selectedLayout}` to `<PDFGenerator …>`.

- [ ] **Step 3: Run and commit**

Run: `cd frontend && bun run test && bun run lint && bun run format && bunx tsc --noEmit`
Expected: PASS, clean.

```bash
git add frontend/src/api frontend/src/components/PDFGenerator frontend/src/App.tsx
git commit -m "feat(frontend): print with the chosen label layout"
```

---

### Task 12: Docs and full check

**Files:**
- Modify: `frontend/CLAUDE.md`

- [ ] **Step 1: Document**

In `frontend/CLAUDE.md`, *Architecture*, append:

```markdown
Label layouts: `src/types/labelLayout.ts` (model), `src/utils/layoutEngine/` (TypeScript twin of the backend's `src/label_layouts/`: template fields, text fitting, planner, Classic), `src/utils/layoutValidation.ts`, `src/hooks/useLabelLayouts.ts` (localStorage), `src/components/LabelRender/` (one label as SVG) and `src/components/LabelLayoutPicker/` (template panel card). The engine must plan exactly like the backend: Vitest runs it over the backend's parity fixtures (`backend/tests/fixtures/label_layouts/`), so a backend planner change fails here until the twin follows. Fonts, mana symbols and the width/field tables are copies of backend files: refresh with `bun run layout:sync` (a test compares them byte for byte).
```

- [ ] **Step 2: Full check**

Run: `cd frontend && bun run lint && bun run format:check && bun run test:coverage && bun run build`
Expected: all pass; coverage over the thresholds; the build succeeds. Check the build output: `font-metrics.json` must not be in the main `index-*.js` chunk (it belongs to the lazy TemplateCustomizer chunk) — `grep -l '"defaultWidth"' dist/assets/*.js` should list only non-`index` chunks. If it is in the main chunk, find which main-bundle import pulls `layoutEngine/fonts.ts` in and break that import.

Run once: `cd backend && uv run pytest -q` (Task 1 changed the backend).

- [ ] **Step 3: Manual check**

With `make dev` (backend on 8080, frontend on 5173):
1. Open the template panel: the Label Layout card shows Classic with a sample label.
2. Export it; import the exported file: a second entry "Classic" appears and is selected; the preview is unchanged.
3. Import `/private/tmp/claude-501/s/085536900520/scratchpad/try/layout.json` (or any layout JSON): the preview changes; generate a PDF: it uses that layout. Switch back to Classic: the PDF is today's label.
4. Switch templates (Avery 5160 → L7157 → a custom template): Classic's preview follows the template.

- [ ] **Step 4: Commit**

```bash
git add frontend/CLAUDE.md
git commit -m "docs(frontend): label layout modules"
```

(The controller pushes and opens the PR `feat(frontend): label layouts — preview, import/export, print` after the final review.)

---

## Self-Review Notes

- Spec §6 item 2 coverage: types (T3), `layoutEngine` (T3–T6), validation (T7), `LabelRender` (T9), Classic JSON (T6 builds it; exported in T10), fonts (T2), `useLabelLayouts` (T8), layout picker + import/export (T10), sending `label_layout` (T11). Spec §3 parity (T5, T6, T7 step 4), CSP (fonts and mana from `'self'`; no `vercel.json` change). Spec §4 errors: invalid import message (T7/T10), corrupt storage → Classic (T8), deleted selection → Classic (T8), backend 400 shown by the existing `ErrorDisplay` (unchanged path).
- Deferred to PR 3 (editor): the canvas, palette, properties, toolbar (save/rename), undo/redo, sample bar with label kinds, real-PDF preview dialog, "preview may differ" on font-load failure (the PR 2 card states the general caveat instead). Note for PR 3: `vercel.json`'s CSP has `object-src 'none'` and no `blob:` in `frame-src`/`default-src`, so the PDF preview dialog will need a CSP change.
- Known limit: the width table covers Latin, Latin-1, Latin Extended-A, general punctuation and ™; other characters measure `defaultWidth` in the browser while ReportLab uses the glyph's real width, so fitting can differ for e.g. Cyrillic set names (none exist on Scryfall today).
