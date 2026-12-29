# Label Layout Editor (PR 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A drag-and-drop label layout editor: a field palette, a canvas where blocks are moved and resized (react-moveable, rubber-band selection with react-selecto), a properties panel (text with fields, font, size, overflow, fallbacks, align, show-when, lock, order, position), a toolbar (layouts, undo/redo, save, save as, rename, delete, reset, import, export) and a real-PDF preview.

**Architecture:** The editor is a lazy chunk opened from the Label Layout card (`LabelLayoutPicker`) as a full-screen dialog. Its state is a pure reducer over a draft `LabelLayout` with an undo history (`editorState.ts`); every component dispatches actions to it. The canvas draws the label with the existing `LabelRender` (the same planner the backend uses) and lays invisible block frames over it that react-moveable drags and resizes; a finished drag is measured from the DOM, converted to label fractions and committed as one action. Saving goes through the existing `useLabelLayouts` hook (localStorage), and the real-PDF preview posts the draft to `/generate-pdf` and shows the PDF in an `<iframe>` from a blob URL.

**Tech Stack:** React 19, TypeScript 6 (strict, lib ES2020), Vite 8, Tailwind 4, Vitest + Testing Library (jsdom), Bun; react-moveable 0.56, react-selecto 1.26. Backend: FastAPI/Pydantic (only the schema export in Task 1).

**Spec:** `docs/archive/superpowers/specs/2026-12-17-label-layout-editor-design.md`, section 2 (Editor UI) and section 6 item 3. PR 1 (#527, backend) and PR 2 (#529, frontend foundation) are merged.

## Global Constraints

- Branch `feat/label-layout-editor` (from `main` at 27027a9). Commit messages follow Conventional Commits; end each with the two trailer lines `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01LR9BUkWVJopKACv3xdZUun`.
- Frontend commands run in `frontend/`: `bun run test -- <path>` (Vitest), `bun run lint` (ESLint, max-warnings 0), `bun run format:check` / `bunx prettier --write <files>`, `bun run build` (tsc + vite). Backend commands run in `backend/`: `uv run pytest <path>`, `make layout-fixtures`.
- Code style: Prettier (single quotes, no semicolons, width 100, trailing commas es5, arrow parens avoid). Strict TS with `lib` ES2020: no `Object.hasOwn`, `Array.prototype.at`, `String.prototype.isWellFormed`. Unused variables start with `_`. `eslint-plugin-react-hooks` v7 recommended rules are on: never read or write `ref.current` during render (only in effects, event handlers and callbacks), never call `setState` synchronously in an effect body.
- Tests are co-located (`Foo.test.tsx` beside `Foo.tsx`); node-environment tests start with `// @vitest-environment node` and add `/// <reference types="node" />` when they import `node:*`. jsdom has no `ResizeObserver` and no `DataTransfer`.
- Layout rules (from the spec, enforced by `validateLayout`): geometry in label fractions, `0 ≤ x, y < 1`, `0 < w, h ≤ 1`, `x + w ≤ 1`, `y + h ≤ 1`; 1–40 blocks with unique ids (1–40 characters); text template 1–200 code points; ≤ 5 fallbacks; ≤ 4 `showWhen` conditions; `4 ≤ minSize ≤ size ≤ 72`; `1 ≤ lineHeight ≤ 3`; `0 ≤ gap ≤ 20`; layout name 1–80 characters. The frontend must never accept what the backend rejects.
- Editor behaviour (spec §2, verbatim where quoted): arrows nudge 1 % (Shift 5 %); Delete/Backspace removes; Ctrl/Cmd+D duplicates; Ctrl/Cmd+Z undo; Ctrl/Cmd+Shift+Z and Ctrl+Y redo; Esc deselects; "Shortcuts are ignored while typing in an input." History capped at 100; "Continuous drags commit once at the end." "Locked blocks can be selected but not moved." "Classic is read-only: editing it starts an unsaved draft that must be saved under a new name." "Leaving with unsaved changes asks for confirmation." New text block: Source Sans Pro Regular 10 pt, `shrink`. Alt disables snapping. Zoom "Fit" (default) and 100–400 %.
- Bundle: the font width table (`src/data/font-metrics.json`, reached through `src/utils/layoutEngine/*`) must never be in the main `index-*.js` chunk; react-moveable and react-selecto must only be in the editor's lazy chunk. `App.tsx` imports types and `useLabelLayouts` only, never the engine or the editor.
- No `window.alert/confirm/prompt`: confirmations are inline UI.
- User-visible copy is American English ("Color").

## File Structure

New, under `frontend/src/components/LabelLayoutEditor/`:

| File | Responsibility |
|---|---|
| `geometry.ts` | Pure frame maths: clamp to the label, rect→fraction, align, distribute, new block ids |
| `editorState.ts` | The editor reducer: draft layout, selection, undo/redo history |
| `testLayouts.ts` | Test-only builders for blocks and layouts |
| `samples.ts` | Sample label kinds: the label the canvas shows and the PDF request for it |
| `fieldCatalog.ts` | Field labels and groups, font/overflow labels, new-block defaults |
| `FieldPalette.tsx` | The left column: fields to drag or click |
| `EditorCanvas.tsx` | The label at zoom, block frames, react-moveable, react-selecto, drop target |
| `controls.tsx` | Small form controls shared by the panels (template input, selects, buttons) |
| `TextProperties.tsx` | Properties of a text block |
| `BlockProperties.tsx` | Properties every block has, plus the text/icon specific ones |
| `PropertiesPanel.tsx` | The right column: block, multi-selection or layout properties |
| `useEditorShortcuts.ts` | Keyboard shortcuts |
| `PdfPreviewPanel.tsx` | Real PDF preview in an iframe |
| `SampleBar.tsx` | Sample set, label kind, hidden blocks, zoom |
| `EditorToolbar.tsx` | Layout picker, name, undo/redo, save, save as, delete, reset, import, export, preview, close |
| `useFontsFailed.ts` | Whether a bundled font failed to load |
| `LabelLayoutEditor.tsx` | The dialog: wires state, panels and the layouts hook |

New elsewhere: `frontend/src/utils/layoutFile.ts` (download/read layout files), `frontend/src/__tests__/layoutSchemaContract.test.ts`, `backend/tests/fixtures/label_layouts/layout-schema.json`.

Modified: `backend/src/label_layouts/export.py`, `backend/tests/unit/test_label_export.py`, `frontend/src/utils/layoutValidation.ts`, `frontend/src/hooks/useLabelLayouts.ts`, `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.tsx`, `frontend/src/components/LabelRender/LabelRender.tsx`, `frontend/src/utils/labelIcons.ts`, `frontend/src/types/labelLayout.ts`, `frontend/src/api/client.ts`, `frontend/src/App.tsx`, `frontend/src/components/TemplateCustomizer/TemplateCustomizer.tsx`, `frontend/vercel.json`, `frontend/src/__tests__/csp.test.ts`, `frontend/package.json` + `bun.lock`, `frontend/CLAUDE.md`.

---

### Task 1: Layout bounds come from the backend model

The frontend validator's numeric bounds are hand-copied from the backend's Pydantic model. Export the model's JSON schema as a parity fixture and test the frontend's bounds against it, so they can't drift. Also export the two checks the editor needs (template text, layout name).

**Files:**
- Modify: `backend/src/label_layouts/export.py`
- Modify: `backend/tests/unit/test_label_export.py`
- Create: `backend/tests/fixtures/label_layouts/layout-schema.json` (generated)
- Modify: `frontend/src/utils/layoutValidation.ts`
- Create: `frontend/src/__tests__/layoutSchemaContract.test.ts`
- Modify: `frontend/src/utils/__tests__/layoutValidation.test.ts` (find the existing file with `ls frontend/src/utils/__tests__`; add the tests there)

**Interfaces:**
- Produces: `LAYOUT_BOUNDS` (`{ layoutIdLength: 64, layoutNameLength: 80, blockIdLength: 40, blocks: { min: 1, max: 40 }, fallbacks: 5, conditions: 4, gap: { min: 0, max: 20 }, size: { min: 4, max: 72 }, lineHeight: { min: 1, max: 3 } }`), `LAYOUT_DEFAULTS`, `templateError(value: string): string | null`, `layoutNameError(name: string): string | null`, all exported from `frontend/src/utils/layoutValidation.ts`.

- [ ] **Step 1: Write the failing backend test**

In `backend/tests/unit/test_label_export.py`, add a row to the `test_fixture_is_up_to_date` parametrize list:

```python
        ("layout-schema.json", export.layout_schema),
```

- [ ] **Step 2: Run it to see it fail**

Run (in `backend/`): `uv run pytest tests/unit/test_label_export.py -q`
Expected: FAIL with `AttributeError: module 'src.label_layouts.export' has no attribute 'layout_schema'`.

- [ ] **Step 3: Export the schema**

In `backend/src/label_layouts/export.py`, import the model (add to the existing `from src.label_layouts.model import ...` line if there is one, else add the line):

```python
from src.label_layouts.model import LabelLayout
```

Add after `label_field_data()`:

```python
def layout_schema() -> dict:
    """The layout model's JSON schema: the frontend checks its validation bounds against it."""
    return LabelLayout.model_json_schema(by_alias=True)
```

And add it to the tuple in `write()`:

```python
        ("label-fields.json", label_field_data()),
        ("layout-schema.json", layout_schema()),
```

- [ ] **Step 4: Generate the fixture and run the backend tests**

Run (in `backend/`): `make layout-fixtures && uv run pytest tests/unit/test_label_export.py -q`
Expected: `layout-schema.json` appears in `tests/fixtures/label_layouts/`; all tests PASS.

- [ ] **Step 5: Write the failing frontend contract test**

Create `frontend/src/__tests__/layoutSchemaContract.test.ts`:

```ts
// @vitest-environment node
/**
 * The frontend validator's bounds and defaults must be the backend model's:
 * backend/tests/fixtures/label_layouts/layout-schema.json is its JSON schema,
 * written by `make layout-fixtures`.
 */
/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ALIGNS, OVERFLOWS, VALIGNS } from '../types/labelLayout'
import {
  LAYOUT_BOUNDS,
  LAYOUT_DEFAULTS,
  MAX_TEMPLATE_LENGTH,
  validateLayout,
} from '../utils/layoutValidation'

interface Property {
  minimum?: number
  maximum?: number
  minLength?: number
  maxLength?: number
  minItems?: number
  maxItems?: number
  default?: unknown
  enum?: string[]
}
interface ObjectSchema {
  properties: Record<string, Property>
}

const schema = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL('../../../backend/tests/fixtures/label_layouts/layout-schema.json', import.meta.url)
    ),
    'utf8'
  )
) as ObjectSchema & { $defs: Record<string, ObjectSchema> }
const layout = schema.properties
const text = schema.$defs.TextBlock.properties
const icon = schema.$defs.IconBlock.properties

describe('layout bounds match the backend model', () => {
  it('bounds the layout', () => {
    expect(layout.id.maxLength).toBe(LAYOUT_BOUNDS.layoutIdLength)
    expect(layout.name.maxLength).toBe(LAYOUT_BOUNDS.layoutNameLength)
    expect(layout.blocks.minItems).toBe(LAYOUT_BOUNDS.blocks.min)
    expect(layout.blocks.maxItems).toBe(LAYOUT_BOUNDS.blocks.max)
    expect(layout.gap.minimum).toBe(LAYOUT_BOUNDS.gap.min)
    expect(layout.gap.maximum).toBe(LAYOUT_BOUNDS.gap.max)
  })

  it('bounds every block', () => {
    for (const block of [text, icon]) {
      expect(block.id.maxLength).toBe(LAYOUT_BOUNDS.blockIdLength)
      expect(block.showWhen.maxItems).toBe(LAYOUT_BOUNDS.conditions)
      expect(block.align.enum).toEqual([...ALIGNS])
      expect(block.valign.enum).toEqual([...VALIGNS])
    }
  })

  it('bounds text blocks', () => {
    expect(text.text.maxLength).toBe(MAX_TEMPLATE_LENGTH)
    expect(text.fallbacks.maxItems).toBe(LAYOUT_BOUNDS.fallbacks)
    for (const key of ['size', 'minSize']) {
      expect(text[key].minimum).toBe(LAYOUT_BOUNDS.size.min)
      expect(text[key].maximum).toBe(LAYOUT_BOUNDS.size.max)
    }
    expect(text.lineHeight.minimum).toBe(LAYOUT_BOUNDS.lineHeight.min)
    expect(text.lineHeight.maximum).toBe(LAYOUT_BOUNDS.lineHeight.max)
    expect(text.overflow.enum).toEqual([...OVERFLOWS])
  })

  it('has the backend defaults', () => {
    expect(layout.gap.default).toBe(LAYOUT_DEFAULTS.gap)
    expect(text.minSize.default).toBe(LAYOUT_DEFAULTS.minSize)
    expect(text.lineHeight.default).toBe(LAYOUT_DEFAULTS.lineHeight)
    expect(text.overflow.default).toBe(LAYOUT_DEFAULTS.overflow)
    expect(text.uppercase.default).toBe(LAYOUT_DEFAULTS.uppercase)
    expect(text.avoid.default).toBe(LAYOUT_DEFAULTS.avoid)
    expect(text.align.default).toBe(LAYOUT_DEFAULTS.align)
    expect(text.valign.default).toBe(LAYOUT_DEFAULTS.valign)
    expect(text.locked.default).toBe(LAYOUT_DEFAULTS.locked)
  })

  it('fills in those defaults when validating', () => {
    const result = validateLayout({
      version: 1,
      id: 'x',
      name: 'X',
      blocks: [{ id: 'a', type: 'text', x: 0, y: 0, w: 1, h: 1, text: 'A', font: 'InterRegular', size: 10 }],
    })
    if (!result.ok) throw new Error(result.error)
    expect(result.layout.gap).toBe(LAYOUT_DEFAULTS.gap)
    expect(result.layout.blocks[0]).toMatchObject({
      minSize: LAYOUT_DEFAULTS.minSize,
      lineHeight: LAYOUT_DEFAULTS.lineHeight,
      overflow: LAYOUT_DEFAULTS.overflow,
      uppercase: LAYOUT_DEFAULTS.uppercase,
      avoid: LAYOUT_DEFAULTS.avoid,
      align: LAYOUT_DEFAULTS.align,
      valign: LAYOUT_DEFAULTS.valign,
      locked: LAYOUT_DEFAULTS.locked,
    })
  })
})
```

Add to the existing layoutValidation test file:

```ts
import { layoutNameError, templateError } from '../layoutValidation'

describe('templateError', () => {
  it('accepts a template with known fields', () => {
    expect(templateError('{code} - {released:MMM yyyy}')).toBeNull()
  })

  it('names the problem', () => {
    expect(templateError('')).toBe('Use 1 to 200 characters')
    expect(templateError('x'.repeat(201))).toBe('Use 1 to 200 characters')
    expect(templateError('{foo}')).toBe('Unknown field {foo}')
    expect(templateError('{code')).toMatch(/Unmatched brace/)
    expect(templateError('\ud800')).toBe('Use 1 to 200 characters')
  })
})

describe('layoutNameError', () => {
  it('accepts 1 to 80 characters', () => {
    expect(layoutNameError('My layout')).toBeNull()
    expect(layoutNameError('')).toBe('Use 1 to 80 characters')
    expect(layoutNameError('x'.repeat(81))).toBe('Use 1 to 80 characters')
  })
})
```

(If that file imports from `'../layoutValidation'` already, merge the names into the existing import instead of adding a second one.)

- [ ] **Step 6: Run them to see them fail**

Run (in `frontend/`): `bun run test -- src/__tests__/layoutSchemaContract.test.ts src/utils/__tests__/layoutValidation.test.ts`
Expected: FAIL: `LAYOUT_BOUNDS`, `LAYOUT_DEFAULTS`, `templateError`, `layoutNameError` are not exported.

- [ ] **Step 7: Use named bounds in the validator and export the checks**

In `frontend/src/utils/layoutValidation.ts`, replace the three private constants

```ts
const MAX_BLOCKS = 40
const MAX_FALLBACKS = 5
const MAX_CONDITIONS = 4
```

with

```ts
/** The backend model's bounds (checked against its JSON schema by layoutSchemaContract.test.ts). */
export const LAYOUT_BOUNDS = {
  layoutIdLength: 64,
  layoutNameLength: 80,
  blockIdLength: 40,
  blocks: { min: 1, max: 40 },
  fallbacks: 5,
  conditions: 4,
  gap: { min: 0, max: 20 },
  size: { min: 4, max: 72 },
  lineHeight: { min: 1, max: 3 },
} as const

/** What an absent optional property means, as in the backend model. */
export const LAYOUT_DEFAULTS = {
  gap: 5,
  minSize: 4,
  lineHeight: 1.2,
  overflow: 'shrink',
  uppercase: false,
  avoid: true,
  align: 'left',
  valign: 'top',
  locked: false,
} as const
```

Then replace every literal bound and default in the file with these names:

- `conditions()`: `MAX_CONDITIONS` → `LAYOUT_BOUNDS.conditions` (both places).
- `block()`: `text(value.id, 1, 40, 'id must be 1 to 40 characters')` → `text(value.id, 1, LAYOUT_BOUNDS.blockIdLength, \`id must be 1 to ${LAYOUT_BOUNDS.blockIdLength} characters\`)`; `choice(value.align, ALIGNS, 'left', …)` → `choice(value.align, ALIGNS, LAYOUT_DEFAULTS.align, …)`; same for `valign` (`LAYOUT_DEFAULTS.valign`), `overflow` (`LAYOUT_DEFAULTS.overflow`); `bool(value.locked, false, 'locked')` → `bool(value.locked, LAYOUT_DEFAULTS.locked, 'locked')`; `bool(value.uppercase, false, …)` → `LAYOUT_DEFAULTS.uppercase`; `bool(value.avoid, true, …)` → `LAYOUT_DEFAULTS.avoid`; `MAX_FALLBACKS` → `LAYOUT_BOUNDS.fallbacks` (both places).
- The size checks become:

```ts
  const { min: sizeMin, max: sizeMax } = LAYOUT_BOUNDS.size
  const size = value.size
  if (!isNumber(size) || size < sizeMin || size > sizeMax)
    fail(`size must be from ${sizeMin} to ${sizeMax} pt`)
  const minSize = value.minSize === undefined ? LAYOUT_DEFAULTS.minSize : value.minSize
  if (!isNumber(minSize) || minSize < sizeMin || minSize > sizeMax)
    fail(`minSize must be from ${sizeMin} to ${sizeMax} pt`)
  if (minSize > size) fail('minSize must not exceed size')
  const { min: lineMin, max: lineMax } = LAYOUT_BOUNDS.lineHeight
  const lineHeight = value.lineHeight === undefined ? LAYOUT_DEFAULTS.lineHeight : value.lineHeight
  if (!isNumber(lineHeight) || lineHeight < lineMin || lineHeight > lineMax)
    fail(`lineHeight must be from ${lineMin} to ${lineMax}`)
```

- `layoutOf()` becomes:

```ts
function layoutOf(value: unknown): LabelLayout {
  if (!isRecord(value)) fail('Not a label layout')
  onlyKeys(value, ['version', 'id', 'name', 'gap', 'blocks'], 'U')
  if (value.version !== 1) fail('Unsupported layout version')
  const { layoutIdLength, layoutNameLength, blocks: count, gap: gapBounds } = LAYOUT_BOUNDS
  const id = text(value.id, 1, layoutIdLength, `Layout id must be 1 to ${layoutIdLength} characters`)
  const name = text(value.name, 1, layoutNameLength, `Layout name must be 1 to ${layoutNameLength} characters`)
  const gap = value.gap === undefined ? LAYOUT_DEFAULTS.gap : value.gap
  if (!isNumber(gap) || gap < gapBounds.min || gap > gapBounds.max)
    fail(`Gap must be from ${gapBounds.min} to ${gapBounds.max} pt`)
  if (!Array.isArray(value.blocks) || value.blocks.length < count.min || value.blocks.length > count.max) {
    fail(`A layout needs ${count.min} to ${count.max} blocks`)
  }
  // (the rest of the function is unchanged)
```

Every message keeps its exact current wording (the existing tests check them). Add at the end of the file:

```ts
/** Why `value` can't be a text block's template or fallback, or null when it can. */
export function templateError(value: string): string | null {
  try {
    template(text(value, 1, MAX_TEMPLATE_LENGTH, `Use 1 to ${MAX_TEMPLATE_LENGTH} characters`))
    return null
  } catch (error) {
    if (error instanceof Invalid) return error.message
    throw error
  }
}

/** Why `name` can't be a layout's name, or null when it can. */
export function layoutNameError(name: string): string | null {
  try {
    text(name, 1, LAYOUT_BOUNDS.layoutNameLength, `Use 1 to ${LAYOUT_BOUNDS.layoutNameLength} characters`)
    return null
  } catch (error) {
    if (error instanceof Invalid) return error.message
    throw error
  }
}
```

- [ ] **Step 8: Run the tests**

Run (in `frontend/`): `bun run test -- src/__tests__ src/utils/__tests__/layoutValidation.test.ts && bun run lint`
Expected: PASS, lint clean.

- [ ] **Step 9: Commit**

```bash
git add backend/src/label_layouts/export.py backend/tests/unit/test_label_export.py backend/tests/fixtures/label_layouts/layout-schema.json frontend/src/utils/layoutValidation.ts frontend/src/__tests__/layoutSchemaContract.test.ts frontend/src/utils/__tests__/layoutValidation.test.ts
git commit -m "test(frontend): check layout bounds against the backend model's schema"
```

---

### Task 2: Storage failures are reported; picker leftovers

`useLabelLayouts` updates its state even when localStorage refuses the write, so a layout that "saved" is gone after a reload. Make every change report whether it was stored. Move the picker's file download/read helpers to a shared module (the editor reuses them), and fix the picker's delete confirmation leftovers from PR 2's review: a confirmation for a layout that was deselected elsewhere must not come back when it is reselected, and focus must land on a control after Confirm or Cancel.

**Files:**
- Modify: `frontend/src/hooks/useLabelLayouts.ts`
- Modify: `frontend/src/hooks/__tests__/useLabelLayouts.test.ts`
- Create: `frontend/src/utils/layoutFile.ts`
- Create: `frontend/src/utils/__tests__/layoutFile.test.ts`
- Modify: `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.tsx`
- Modify: `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.test.tsx`

**Interfaces:**
- Produces: `useLabelLayouts()` mutators now return results: `select(id): boolean`, `saveLayout(layout): boolean`, `importLayout(json): LayoutResult` (a storage failure is `{ ok: false, error: STORAGE_ERROR }`), `deleteLayout(id): boolean`; `STORAGE_ERROR` string exported from `useLabelLayouts.ts`. `downloadLayout(layout: LabelLayout): void`, `readLayoutFile(file: File): Promise<{ ok: true; text: string } | { ok: false; error: string }>`, `MAX_IMPORT_BYTES` from `frontend/src/utils/layoutFile.ts`.

- [ ] **Step 1: Write the failing hook tests**

Add to `frontend/src/hooks/__tests__/useLabelLayouts.test.ts` (it already imports `renderHook`, `act` and the hook; add `vi` and `STORAGE_ERROR` to the imports; reuse the file's existing valid-layout JSON helper if it has one, otherwise use the `layoutJson` below):

```ts
const layoutJson = JSON.stringify({
  version: 1,
  id: 'mine',
  name: 'Mine',
  blocks: [{ id: 'a', type: 'text', x: 0, y: 0, w: 1, h: 1, text: '{code}', font: 'InterRegular', size: 10 }],
})

describe('when storage refuses writes', () => {
  const refuse = () =>
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })

  afterEach(() => vi.restoreAllMocks())

  it('reports a failed import and keeps the state', () => {
    const { result } = renderHook(() => useLabelLayouts())
    refuse()
    let outcome!: ReturnType<typeof result.current.importLayout>
    act(() => {
      outcome = result.current.importLayout(layoutJson)
    })
    expect(outcome).toEqual({ ok: false, error: STORAGE_ERROR })
    expect(result.current.layouts).toEqual([])
  })

  it('reports a failed save, delete and select', () => {
    const { result } = renderHook(() => useLabelLayouts())
    act(() => {
      result.current.importLayout(layoutJson)
    })
    const saved = result.current.layouts[0]
    refuse()
    let outcomes: boolean[] = []
    act(() => {
      outcomes = [
        result.current.saveLayout({ ...saved, name: 'Renamed' }),
        result.current.deleteLayout(saved.id),
        result.current.select('classic'),
      ]
    })
    expect(outcomes).toEqual([false, false, false])
    expect(result.current.layouts).toEqual([saved])
    expect(result.current.selectedId).toBe(saved.id)
  })

  it('reports successful changes', () => {
    const { result } = renderHook(() => useLabelLayouts())
    act(() => {
      result.current.importLayout(layoutJson)
    })
    const saved = result.current.layouts[0]
    let outcomes: boolean[] = []
    act(() => {
      outcomes = [result.current.saveLayout({ ...saved, name: 'Renamed' })]
    })
    act(() => {
      outcomes.push(result.current.select('classic'), result.current.deleteLayout(saved.id))
    })
    expect(outcomes).toEqual([true, true, true])
  })
})
```

Also find the existing test `refuses to save a layout under the id classic` and add `expect(...saveLayout(...)).toBe(false)` for its call (capture the return value inside `act`).

- [ ] **Step 2: Run them to see them fail**

Run: `bun run test -- src/hooks/__tests__/useLabelLayouts.test.ts`
Expected: FAIL (`STORAGE_ERROR` not exported; mutators return `undefined`).

- [ ] **Step 3: Make every change report whether it was stored**

In `frontend/src/hooks/useLabelLayouts.ts`, add below `STORAGE_KEY`:

```ts
/** Why a change didn't stick: localStorage is full or turned off. */
export const STORAGE_ERROR = "Couldn't save to this browser's storage (it may be full or turned off)"
```

Replace `change`, `select`, `saveLayout`, `importLayout` and `deleteLayout` with:

```ts
  // Write first: a change that can't be stored would be gone after a reload,
  // so the state only follows a write that succeeded.
  const change = useCallback((apply: (current: StoredLayouts) => StoredLayouts): boolean => {
    const next = apply(readStored())
    if (!setStorageItem(STORAGE_KEY, next)) return false
    setState(next)
    return true
  }, [])

  const select = useCallback(
    (id: string): boolean =>
      change(current => ({
        ...current,
        selectedId: current.layouts.some(l => l.id === id) ? id : CLASSIC_ID,
      })),
    [change]
  )

  const saveLayout = useCallback(
    (layout: LabelLayout): boolean => {
      // `classic` is the built-in layout's id; a saved layout must not shadow it.
      if (layout.id === CLASSIC_ID) return false
      return change(current => ({
        ...current,
        layouts: current.layouts.some(l => l.id === layout.id)
          ? current.layouts.map(l => (l.id === layout.id ? layout : l))
          : [...current.layouts, layout],
      }))
    },
    [change]
  )

  const importLayout = useCallback(
    (json: string): LayoutResult => {
      const result = parseLayoutJson(json)
      if (!result.ok) return result
      // A fresh id: importing the same file twice gives two layouts, never a clash.
      const layout = { ...result.layout, id: crypto.randomUUID() }
      const stored = change(current => ({
        selectedId: layout.id,
        layouts: [...current.layouts, layout],
      }))
      return stored ? { ok: true, layout } : { ok: false, error: STORAGE_ERROR }
    },
    [change]
  )

  const deleteLayout = useCallback(
    (id: string): boolean =>
      change(current => ({
        selectedId: current.selectedId === id ? CLASSIC_ID : current.selectedId,
        layouts: current.layouts.filter(l => l.id !== id),
      })),
    [change]
  )
```

- [ ] **Step 4: Run the hook tests**

Run: `bun run test -- src/hooks/__tests__/useLabelLayouts.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing layoutFile tests**

Create `frontend/src/utils/__tests__/layoutFile.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadLayout, MAX_IMPORT_BYTES, readLayoutFile } from '../layoutFile'
import type { LabelLayout } from '../../types/labelLayout'

const layout: LabelLayout = {
  version: 1,
  id: 'x',
  name: 'My Layout: v2',
  gap: 5,
  blocks: [],
}

const originalCreate = URL.createObjectURL
const originalRevoke = URL.revokeObjectURL
afterEach(() => {
  URL.createObjectURL = originalCreate
  URL.revokeObjectURL = originalRevoke
  vi.useRealTimers()
})

describe('downloadLayout', () => {
  it('downloads pretty JSON named after the layout', async () => {
    vi.useFakeTimers()
    let blob: Blob | undefined
    URL.createObjectURL = vi.fn((b: Blob) => {
      blob = b
      return 'blob:x'
    })
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      expect(this.download).toBe('my-layout-v2.json')
      expect(this.href).toBe('blob:x')
    })
    downloadLayout(layout)
    expect(click).toHaveBeenCalledOnce()
    expect(await blob!.text()).toBe(JSON.stringify(layout, null, 2) + '\n')
    vi.runAllTimers()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x')
    click.mockRestore()
  })
})

describe('readLayoutFile', () => {
  it('reads the text', async () => {
    const result = await readLayoutFile(new File(['{"a":1}'], 'a.json'))
    expect(result).toEqual({ ok: true, text: '{"a":1}' })
  })

  it('refuses a file that is too large to be a layout', async () => {
    const file = new File(['x'], 'big.json')
    Object.defineProperty(file, 'size', { value: MAX_IMPORT_BYTES + 1 })
    expect(await readLayoutFile(file)).toEqual({ ok: false, error: 'Layout is too large' })
  })

  it('reports an unreadable file', async () => {
    const file = new File(['x'], 'bad.json')
    file.text = () => Promise.reject(new Error('gone'))
    expect(await readLayoutFile(file)).toEqual({
      ok: false,
      error: 'the file could not be read',
    })
  })
})
```

- [ ] **Step 6: Run them to see them fail**

Run: `bun run test -- src/utils/__tests__/layoutFile.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 7: Create layoutFile.ts**

Create `frontend/src/utils/layoutFile.ts` (the code moves out of `LabelLayoutPicker.tsx` unchanged in behaviour):

```ts
import type { LabelLayout } from '../types/labelLayout'
import { MAX_LAYOUT_JSON_LENGTH } from './layoutValidation'

// The largest file read: a valid layout is at most 64,000 characters, up to 4 bytes each in UTF-8.
export const MAX_IMPORT_BYTES = 4 * MAX_LAYOUT_JSON_LENGTH

/** Save `layout` as a pretty-printed .json download named after it. */
export function downloadLayout(layout: LabelLayout): void {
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

export type LayoutFileResult = { ok: true; text: string } | { ok: false; error: string }

/** A layout file's text, or why it can't be read. */
export async function readLayoutFile(file: File): Promise<LayoutFileResult> {
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: 'Layout is too large' }
  try {
    return { ok: true, text: await file.text() }
  } catch {
    return { ok: false, error: 'the file could not be read' }
  }
}
```

Note `'My Layout: v2'` becomes `My-Layout-v2` → lower-cased `my-layout-v2`: the regex replaces `: ` (one run) with one `-`.

- [ ] **Step 8: Write the failing picker tests**

Add to `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.test.tsx` (it already has `setup()`, `layoutJson`, `userEvent`, `screen`; add `vi`, `act` imports as needed):

```ts
async function importAndConfirmDelete() {
  const ctx = setup()
  await userEvent.upload(
    screen.getByLabelText('Import layout file'),
    new File([layoutJson], 'big-code.json', { type: 'application/json' })
  )
  ctx.rerender()
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  return ctx
}

describe('LabelLayoutPicker delete confirmation', () => {
  it('drops a confirmation when the layout is deselected elsewhere', async () => {
    const { hook, rerender } = await importAndConfirmDelete()
    const id = hook.result.current.selectedId
    expect(screen.getByRole('button', { name: 'Confirm delete' })).toBeInTheDocument()
    act(() => {
      hook.result.current.select('classic')
    })
    rerender()
    act(() => {
      hook.result.current.select(id)
    })
    rerender()
    expect(screen.queryByRole('button', { name: 'Confirm delete' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
  })

  it('returns focus to Delete after Cancel', async () => {
    await importAndConfirmDelete()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus()
  })

  it('moves focus to the layout list after deleting', async () => {
    const { rerender } = await importAndConfirmDelete()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
    rerender()
    expect(screen.getByLabelText('Label layout')).toHaveFocus()
  })

  it('says so when the deletion could not be stored', async () => {
    const { rerender } = await importAndConfirmDelete()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
    rerender()
    expect(screen.getByRole('alert')).toHaveTextContent("Can't delete Big code:")
    vi.restoreAllMocks()
  })
})
```

- [ ] **Step 9: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutPicker`
Expected: the new tests FAIL (the stale confirmation comes back; focus stays on `<body>`; no alert).

- [ ] **Step 10: Update the picker**

In `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.tsx`:

1. Imports: remove `MAX_LAYOUT_JSON_LENGTH`; add

```ts
import { STORAGE_ERROR } from '../../hooks/useLabelLayouts'
import { downloadLayout, readLayoutFile } from '../../utils/layoutFile'
```

(`LabelLayoutsApi` is already imported as a type from the same module: keep it a type import and add `STORAGE_ERROR` as a value import line.)

2. Delete the `MAX_IMPORT_BYTES` constant and its comment.

3. Replace the state/confirm block

```ts
  const [importError, setImportError] = useState<string | null>(null)
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
```

with

```ts
  const [error, setError] = useState<string | null>(null)
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const deleteRef = useRef<HTMLButtonElement>(null)
  const selectRef = useRef<HTMLSelectElement>(null)
  // Where focus goes after the confirmation closes (its buttons disappear).
  const [focusAfter, setFocusAfter] = useState<'delete' | 'select' | null>(null)
```

4. Replace

```ts
  // Only the layout the confirmation was asked for; a changed selection cancels it.
  const confirmId = confirmingDeleteId === api.selectedId ? confirmingDeleteId : null
  useEffect(() => {
    if (confirmId) confirmRef.current?.focus()
  }, [confirmId])
```

with

```ts
  // A selection changed elsewhere (another tab, the editor) cancels the confirmation:
  // it must not come back when that layout is selected again.
  if (confirmingDeleteId !== null && confirmingDeleteId !== api.selectedId) {
    setConfirmingDeleteId(null)
  }
  const confirmId = confirmingDeleteId === api.selectedId ? confirmingDeleteId : null
  useEffect(() => {
    if (confirmId) confirmRef.current?.focus()
  }, [confirmId])
  useEffect(() => {
    if (focusAfter === 'delete') deleteRef.current?.focus()
    if (focusAfter === 'select') selectRef.current?.focus()
  }, [focusAfter])
```

5. Replace `handleImport` and `handleExport` with

```ts
  const handleImport = async (file: File | undefined) => {
    if (!file) return
    const read = await readLayoutFile(file)
    const result = read.ok ? api.importLayout(read.text) : read
    setError(result.ok ? null : `Can't import ${file.name}: ${result.error}`)
  }

  const handleDelete = (id: string, name: string) => {
    setConfirmingDeleteId(null)
    if (api.deleteLayout(id)) {
      setError(null)
      setFocusAfter('select')
    } else {
      setError(`Can't delete ${name}: ${STORAGE_ERROR}`)
      setFocusAfter('delete')
    }
  }
```

6. In the JSX: add `ref={selectRef}` to the `<select>`; change its `onChange` to `e => { setConfirmingDeleteId(null); setFocusAfter(null); api.select(e.target.value) }`; change the Export button's `onClick` to `() => layout && downloadLayout(layout)`; change the Confirm button's `onClick` to `() => handleDelete(confirmId, api.selectedLayout!.name)` (inside the `api.selectedLayout &&` branch, so it is non-null; write it as `api.selectedLayout && handleDelete(confirmId, api.selectedLayout.name)` to avoid the `!`); change Cancel's `onClick` to `() => { setConfirmingDeleteId(null); setFocusAfter('delete') }`; add `ref={deleteRef}` to the Delete button and change its `onClick` to `() => { setFocusAfter(null); setConfirmingDeleteId(api.selectedId) }`; rename `importError` to `error` in the alert paragraph.

`focusAfter` is reset to `null` whenever a new confirmation starts, so the effect re-runs on the next Cancel/Confirm even when the value repeats.

- [ ] **Step 11: Run the picker and hook tests, lint and format**

Run: `bun run test -- src/components/LabelLayoutPicker src/hooks src/utils/__tests__/layoutFile.test.ts && bun run lint && bunx prettier --check src`
Expected: PASS; lint and format clean.

- [ ] **Step 12: Commit**

```bash
git add frontend/src/hooks/useLabelLayouts.ts frontend/src/hooks/__tests__/useLabelLayouts.test.ts frontend/src/utils/layoutFile.ts frontend/src/utils/__tests__/layoutFile.test.ts frontend/src/components/LabelLayoutPicker
git commit -m "fix(frontend): report layouts that can't be stored, tidy the delete confirmation"
```

---

### Task 3: Frame geometry

Pure maths the canvas, the properties panel and the reducer share. A frame is a block's box in label fractions.

**Files:**
- Create: `frontend/src/components/LabelLayoutEditor/geometry.ts`
- Create: `frontend/src/components/LabelLayoutEditor/geometry.test.ts`

**Interfaces:**
- Produces: `interface Frame { x: number; y: number; w: number; h: number }`, `interface Point { x: number; y: number }`, `type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'`, `MIN_SIDE = 0.02`, `clampFrame(frame: Frame): Frame`, `frameOf(block: Block): Frame`, `sameFrame(a: Frame, b: Frame): boolean`, `frameAt(center: Point, w: number, h: number): Frame`, `frameFromRect(rect: RectLike, label: RectLike): Frame`, `pointIn(clientX: number, clientY: number, label: RectLike): Point`, `alignFrames(frames: Frame[], edge: AlignEdge): Frame[]`, `distributeFrames(frames: Frame[], axis: 'x' | 'y'): Frame[]`, `newBlockId(taken: Iterable<string>): string`, where `RectLike = { left: number; top: number; width: number; height: number }`.

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/components/LabelLayoutEditor/geometry.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  alignFrames,
  clampFrame,
  distributeFrames,
  frameAt,
  frameFromRect,
  MIN_SIDE,
  newBlockId,
  pointIn,
  sameFrame,
} from './geometry'

describe('clampFrame', () => {
  it('keeps a frame inside the label', () => {
    expect(clampFrame({ x: 0.95, y: -0.2, w: 0.1, h: 0.3 })).toEqual({ x: 0.9, y: 0, w: 0.1, h: 0.3 })
  })

  it('keeps sides between MIN_SIDE and the whole label', () => {
    expect(clampFrame({ x: 0, y: 0, w: 0.001, h: 3 })).toEqual({ x: 0, y: 0, w: MIN_SIDE, h: 1 })
  })

  it('rounds to 4 places', () => {
    expect(clampFrame({ x: 0.123456, y: 0.5, w: 0.333333, h: 0.25 })).toEqual({
      x: 0.1235,
      y: 0.5,
      w: 0.3333,
      h: 0.25,
    })
  })

  it('treats a non-number as the lowest value', () => {
    expect(clampFrame({ x: NaN, y: Infinity, w: NaN, h: 0.5 })).toEqual({
      x: 0,
      y: 0,
      w: MIN_SIDE,
      h: 0.5,
    })
  })

  it('never lets x + w pass 1 by more than the backend tolerance', () => {
    for (const x of [0.12345, 0.87655, 0.5, 0.99999]) {
      for (const w of [0.12345, 0.87655, 0.5, 0.99999]) {
        const f = clampFrame({ x, y: 0, w, h: 0.5 })
        expect(f.x + f.w).toBeLessThanOrEqual(1 + 1e-6)
        expect(f.x).toBeLessThan(1)
      }
    }
  })
})

describe('frames from the DOM', () => {
  const label = { left: 100, top: 50, width: 200, height: 100 }

  it('converts a client rect to label fractions', () => {
    const frame = frameFromRect({ left: 150, top: 75, width: 100, height: 25 }, label)
    expect(frame).toEqual({ x: 0.25, y: 0.25, w: 0.5, h: 0.25 })
  })

  it('converts a client point, clamped to the label', () => {
    expect(pointIn(200, 100, label)).toEqual({ x: 0.5, y: 0.5 })
    expect(pointIn(0, 1000, label)).toEqual({ x: 0, y: 1 })
  })

  it('centres a new frame on a point', () => {
    expect(frameAt({ x: 0.5, y: 0.5 }, 0.2, 0.4)).toEqual({ x: 0.4, y: 0.3, w: 0.2, h: 0.4 })
    expect(frameAt({ x: 0, y: 1 }, 0.2, 0.4)).toEqual({ x: 0, y: 0.6, w: 0.2, h: 0.4 })
  })

  it('compares frames by value', () => {
    expect(sameFrame({ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1 })).toBe(true)
    expect(sameFrame({ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 0.5 })).toBe(false)
  })
})

describe('alignFrames', () => {
  const a = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }
  const b = { x: 0.5, y: 0.4, w: 0.3, h: 0.4 }

  it('aligns one frame to the label', () => {
    expect(alignFrames([a], 'right')).toEqual([{ ...a, x: 0.8 }])
    expect(alignFrames([a], 'middle')).toEqual([{ ...a, y: 0.4 }])
  })

  it('aligns several frames to their joint bounds', () => {
    expect(alignFrames([a, b], 'left')).toEqual([a, { ...b, x: 0.1 }])
    expect(alignFrames([a, b], 'right')).toEqual([{ ...a, x: 0.6 }, b])
    expect(alignFrames([a, b], 'center')).toEqual([
      { ...a, x: 0.35 },
      { ...b, x: 0.3 },
    ])
    expect(alignFrames([a, b], 'top')).toEqual([a, { ...b, y: 0.1 }])
    expect(alignFrames([a, b], 'bottom')).toEqual([{ ...a, y: 0.6 }, b])
    expect(alignFrames([a, b], 'middle')).toEqual([
      { ...a, y: 0.35 },
      { ...b, y: 0.25 },
    ])
  })
})

describe('distributeFrames', () => {
  it('spaces frames evenly between the outer two, keeping their order', () => {
    const frames = [
      { x: 0.8, y: 0, w: 0.1, h: 0.1 },
      { x: 0, y: 0, w: 0.1, h: 0.1 },
      { x: 0.5, y: 0, w: 0.1, h: 0.1 },
    ]
    expect(distributeFrames(frames, 'x').map(f => f.x)).toEqual([0.8, 0, 0.4])
  })

  it('leaves fewer than three frames alone', () => {
    const frames = [
      { x: 0, y: 0, w: 0.1, h: 0.1 },
      { x: 0.5, y: 0.7, w: 0.1, h: 0.1 },
    ]
    expect(distributeFrames(frames, 'y')).toBe(frames)
  })
})

describe('newBlockId', () => {
  it('makes a short id no other block has', () => {
    const taken = ['b-1', 'b-2']
    const id = newBlockId(taken)
    expect(taken).not.toContain(id)
    expect(id.length).toBeLessThanOrEqual(40)
    expect(id).toMatch(/^b-[0-9a-f]{8}$/)
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutEditor/geometry.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement geometry.ts**

Create `frontend/src/components/LabelLayoutEditor/geometry.ts`:

```ts
import type { Block } from '../../types/labelLayout'

/** A block's box in fractions of the label (0–1), origin top-left. */
export interface Frame {
  x: number
  y: number
  w: number
  h: number
}

export interface Point {
  x: number
  y: number
}

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

interface RectLike {
  left: number
  top: number
  width: number
  height: number
}

/** The smallest side the editor gives a block, as a fraction of the label. */
export const MIN_SIDE = 0.02
// Fractions are stored to 4 places: a 0.01 pt step on a 4-inch label.
const PRECISION = 10_000

function clamp(n: number, low: number, high: number): number {
  if (!Number.isFinite(n)) return low
  return Math.min(high, Math.max(low, n))
}

const round = (n: number) => Math.round(n * PRECISION) / PRECISION

/**
 * The frame moved and sized to fit the label: sides from MIN_SIDE to 1, inside
 * 0–1, rounded. x is clamped after rounding, so x + w stays within float error of 1.
 */
export function clampFrame(frame: Frame): Frame {
  const w = clamp(round(frame.w), MIN_SIDE, 1)
  const h = clamp(round(frame.h), MIN_SIDE, 1)
  const x = clamp(round(frame.x), 0, 1 - w)
  const y = clamp(round(frame.y), 0, 1 - h)
  return { x, y, w, h }
}

export function frameOf(block: Block): Frame {
  return { x: block.x, y: block.y, w: block.w, h: block.h }
}

export function sameFrame(a: Frame, b: Frame): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
}

/** A w × h frame centred on `center`, kept inside the label. */
export function frameAt(center: Point, w: number, h: number): Frame {
  return clampFrame({ x: center.x - w / 2, y: center.y - h / 2, w, h })
}

/** An element's client rect as a frame of the label whose client rect is `label`. */
export function frameFromRect(rect: RectLike, label: RectLike): Frame {
  return clampFrame({
    x: (rect.left - label.left) / label.width,
    y: (rect.top - label.top) / label.height,
    w: rect.width / label.width,
    h: rect.height / label.height,
  })
}

/** A client point as label fractions, clamped to the label. */
export function pointIn(clientX: number, clientY: number, label: RectLike): Point {
  return {
    x: clamp((clientX - label.left) / label.width, 0, 1),
    y: clamp((clientY - label.top) / label.height, 0, 1),
  }
}

function bounds(frames: Frame[]): Frame {
  const x = Math.min(...frames.map(f => f.x))
  const y = Math.min(...frames.map(f => f.y))
  const right = Math.max(...frames.map(f => f.x + f.w))
  const bottom = Math.max(...frames.map(f => f.y + f.h))
  return { x, y, w: right - x, h: bottom - y }
}

function alignedTo(f: Frame, b: Frame, edge: AlignEdge): Partial<Frame> {
  switch (edge) {
    case 'left':
      return { x: b.x }
    case 'center':
      return { x: b.x + (b.w - f.w) / 2 }
    case 'right':
      return { x: b.x + b.w - f.w }
    case 'top':
      return { y: b.y }
    case 'middle':
      return { y: b.y + (b.h - f.h) / 2 }
    case 'bottom':
      return { y: b.y + b.h - f.h }
  }
}

/** Frames aligned on `edge`: one frame to the label, several to their joint bounds. */
export function alignFrames(frames: Frame[], edge: AlignEdge): Frame[] {
  if (frames.length === 0) return frames
  const b = frames.length === 1 ? { x: 0, y: 0, w: 1, h: 1 } : bounds(frames)
  return frames.map(f => clampFrame({ ...f, ...alignedTo(f, b, edge) }))
}

/**
 * Frames spaced evenly along `axis`: the first and last (by position) stay, the
 * others get equal gaps between them. Fewer than three frames are returned as is.
 */
export function distributeFrames(frames: Frame[], axis: 'x' | 'y'): Frame[] {
  if (frames.length < 3) return frames
  const pos = axis
  const size = axis === 'x' ? 'w' : 'h'
  const order = frames.map((_, i) => i).sort((a, b) => frames[a][pos] - frames[b][pos])
  const first = frames[order[0]]
  const last = frames[order[order.length - 1]]
  const span = last[pos] + last[size] - first[pos]
  const used = frames.reduce((sum, f) => sum + f[size], 0)
  const space = (span - used) / (frames.length - 1)
  const result = [...frames]
  let cursor = first[pos]
  for (const i of order) {
    result[i] = clampFrame({ ...frames[i], [pos]: cursor })
    cursor += frames[i][size] + space
  }
  return result
}

/** A block id no block in `taken` has (layouts allow 1–40 characters). */
export function newBlockId(taken: Iterable<string>): string {
  const used = new Set(taken)
  for (;;) {
    const id = `b-${crypto.randomUUID().slice(0, 8)}`
    if (!used.has(id)) return id
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `bun run test -- src/components/LabelLayoutEditor/geometry.test.ts && bun run lint`
Expected: PASS. (If a float assertion like `0.35` fails by 1e-17, the fault is in the code, not the test: every returned frame passes through `clampFrame`, which rounds.)

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/LabelLayoutEditor/geometry.ts frontend/src/components/LabelLayoutEditor/geometry.test.ts
git commit -m "feat(frontend): frame geometry for the layout editor"
```

---

### Task 4: Editor state with undo/redo

The editor's single source of truth: a reducer over the draft layout, the selection and the history. Pure, so every editing rule is unit-tested here and the components stay thin.

**Files:**
- Create: `frontend/src/components/LabelLayoutEditor/editorState.ts`
- Create: `frontend/src/components/LabelLayoutEditor/editorState.test.ts`
- Create: `frontend/src/components/LabelLayoutEditor/testLayouts.ts`

**Interfaces:**
- Consumes: Task 3's `geometry.ts`; `LAYOUT_BOUNDS` (Task 1).
- Produces:
  - `HISTORY_LIMIT = 100`, `DUPLICATE_OFFSET = 0.03`
  - `interface EditorState { draft: LabelLayout; selection: string[]; past: LabelLayout[]; future: LabelLayout[]; mergeKey: string | null }`
  - `type BlockPatch = Partial<Omit<TextBlock, 'id' | 'type'>> | Partial<Omit<IconBlock, 'id' | 'type'>>`
  - `type LayoutPatch = Partial<Pick<LabelLayout, 'name' | 'gap'>>`
  - `type EditorAction` (union below), `initEditorState(layout: LabelLayout): EditorState`, `editorReducer(state: EditorState, action: EditorAction): EditorState`
  - test helpers `textBlock(overrides?)`, `iconBlock(overrides?)`, `layoutOf(blocks, overrides?)` in `testLayouts.ts`

```ts
export type EditorAction =
  | { type: 'load'; layout: LabelLayout } // a new editing session: history cleared
  | { type: 'replace'; layout: LabelLayout } // e.g. Reset: undoable
  | { type: 'select'; ids: string[]; additive?: boolean }
  | { type: 'toggleSelect'; id: string }
  | { type: 'add'; block: Block }
  | { type: 'patch'; id: string; patch: BlockPatch; mergeKey?: string }
  | { type: 'setFrames'; frames: ReadonlyMap<string, Frame> }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'remove' }
  | { type: 'duplicate' }
  | { type: 'reorder'; direction: 'forward' | 'backward' }
  | { type: 'align'; edge: AlignEdge }
  | { type: 'distribute'; axis: 'x' | 'y' }
  | { type: 'layout'; patch: LayoutPatch; mergeKey?: string }
  | { type: 'undo' }
  | { type: 'redo' }
```

- [ ] **Step 1: Create the test helpers**

Create `frontend/src/components/LabelLayoutEditor/testLayouts.ts`:

```ts
/** Block and layout builders for the editor's tests. */
import type { Block, IconBlock, LabelLayout, TextBlock } from '../../types/labelLayout'

export function textBlock(overrides: Partial<TextBlock> = {}): TextBlock {
  return {
    id: 't1',
    type: 'text',
    x: 0.1,
    y: 0.1,
    w: 0.5,
    h: 0.3,
    align: 'left',
    valign: 'top',
    showWhen: [],
    locked: false,
    text: '{name}',
    fallbacks: [],
    font: 'SourceSansProRegular',
    size: 10,
    minSize: 6,
    uppercase: false,
    overflow: 'shrink',
    lineHeight: 1.2,
    avoid: true,
    ...overrides,
  }
}

export function iconBlock(overrides: Partial<IconBlock> = {}): IconBlock {
  return {
    id: 'i1',
    type: 'icon',
    x: 0.7,
    y: 0.1,
    w: 0.2,
    h: 0.5,
    align: 'center',
    valign: 'middle',
    showWhen: [],
    locked: false,
    source: 'set_symbol',
    ...overrides,
  }
}

export function layoutOf(blocks: Block[], overrides: Partial<LabelLayout> = {}): LabelLayout {
  return { version: 1, id: 'test', name: 'Test', gap: 5, blocks, ...overrides }
}
```

- [ ] **Step 2: Write the failing tests**

Create `frontend/src/components/LabelLayoutEditor/editorState.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  DUPLICATE_OFFSET,
  editorReducer,
  HISTORY_LIMIT,
  initEditorState,
  type EditorAction,
  type EditorState,
} from './editorState'
import { iconBlock, layoutOf, textBlock } from './testLayouts'

const a = textBlock({ id: 'a', x: 0.1, y: 0.1, w: 0.2, h: 0.2 })
const b = textBlock({ id: 'b', x: 0.5, y: 0.4, w: 0.3, h: 0.4 })
const c = iconBlock({ id: 'c', x: 0.7, y: 0.1, w: 0.2, h: 0.2 })

function run(state: EditorState, ...actions: EditorAction[]): EditorState {
  return actions.reduce(editorReducer, state)
}
const start = (selection: string[] = []) =>
  run(initEditorState(layoutOf([a, b, c])), { type: 'select', ids: selection })
const block = (state: EditorState, id: string) => state.draft.blocks.find(x => x.id === id)!

describe('selection', () => {
  it('selects, adds to and toggles the selection', () => {
    let s = start()
    s = run(s, { type: 'select', ids: ['a'] })
    expect(s.selection).toEqual(['a'])
    s = run(s, { type: 'select', ids: ['b', 'a'], additive: true })
    expect(s.selection).toEqual(['a', 'b'])
    s = run(s, { type: 'toggleSelect', id: 'a' })
    expect(s.selection).toEqual(['b'])
    s = run(s, { type: 'toggleSelect', id: 'c' })
    expect(s.selection).toEqual(['b', 'c'])
  })

  it('ignores ids that are not blocks', () => {
    expect(run(start(), { type: 'select', ids: ['a', 'nope'] }).selection).toEqual(['a'])
  })

  it('does not change the history', () => {
    expect(run(start(), { type: 'select', ids: ['a'] }).past).toEqual([])
  })
})

describe('adding and removing', () => {
  it('adds a block on top and selects it', () => {
    const d = textBlock({ id: 'd' })
    const s = run(start(['a']), { type: 'add', block: d })
    expect(s.draft.blocks.map(x => x.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(s.selection).toEqual(['d'])
    expect(s.past).toHaveLength(1)
  })

  it('refuses a 41st block', () => {
    const many = Array.from({ length: 40 }, (_, i) => textBlock({ id: `x${i}` }))
    const s = initEditorState(layoutOf(many))
    expect(run(s, { type: 'add', block: textBlock({ id: 'new' }) })).toBe(s)
  })

  it('removes the selected blocks', () => {
    const s = run(start(['a', 'c']), { type: 'remove' })
    expect(s.draft.blocks.map(x => x.id)).toEqual(['b'])
    expect(s.selection).toEqual([])
  })

  it('duplicates the selection above everything, offset, and selects the copies', () => {
    const s = run(start(['a', 'b']), { type: 'duplicate' })
    expect(s.draft.blocks).toHaveLength(5)
    const [copyA, copyB] = s.draft.blocks.slice(3)
    expect(s.selection).toEqual([copyA.id, copyB.id])
    expect(new Set(s.draft.blocks.map(x => x.id)).size).toBe(5)
    expect(copyA.text).toBe(a.text)
    expect(copyA.x).toBeCloseTo(a.x + DUPLICATE_OFFSET)
    expect(copyA.y).toBeCloseTo(a.y + DUPLICATE_OFFSET)
    expect(copyB.x).toBeCloseTo(b.x + DUPLICATE_OFFSET)
  })
})

describe('editing', () => {
  it('patches a block', () => {
    const s = run(start(), { type: 'patch', id: 'a', patch: { text: '{code}', size: 12 } })
    expect(block(s, 'a')).toMatchObject({ text: '{code}', size: 12 })
    expect(s.past).toHaveLength(1)
  })

  it('ignores properties the block does not have', () => {
    const s = run(start(), { type: 'patch', id: 'c', patch: { text: '{code}' } })
    expect(block(s, 'c')).toEqual(c)
    expect(s.past).toEqual([])
  })

  it('does not record a patch that changes nothing', () => {
    const s = run(start(), { type: 'patch', id: 'a', patch: { size: a.size, showWhen: [] } })
    expect(s.past).toEqual([])
  })

  it('merges changes with the same key into one undo step', () => {
    const s = run(
      start(),
      { type: 'patch', id: 'a', patch: { text: '{c' + '}' }, mergeKey: 'text:a' },
      { type: 'patch', id: 'a', patch: { text: '{co' + 'de}' }, mergeKey: 'text:a' },
      { type: 'patch', id: 'a', patch: { size: 14 }, mergeKey: 'size:a' }
    )
    expect(s.past).toHaveLength(2)
    const undone = run(s, { type: 'undo' }, { type: 'undo' })
    expect(block(undone, 'a')).toEqual(a)
  })

  it('starts a new undo step after a selection change', () => {
    const s = run(
      start(),
      { type: 'patch', id: 'a', patch: { size: 11 }, mergeKey: 'size:a' },
      { type: 'select', ids: ['b'] },
      { type: 'patch', id: 'a', patch: { size: 12 }, mergeKey: 'size:a' }
    )
    expect(s.past).toHaveLength(2)
  })

  it('changes the layout name and gap', () => {
    const s = run(start(), { type: 'layout', patch: { name: 'Mine', gap: 3 } })
    expect(s.draft).toMatchObject({ name: 'Mine', gap: 3 })
    expect(run(s, { type: 'layout', patch: { gap: 3 } }).past).toHaveLength(1)
  })
})

describe('moving', () => {
  it('commits frames from a drag, clamped to the label', () => {
    const s = run(start(), {
      type: 'setFrames',
      frames: new Map([['a', { x: 0.95, y: 0.5, w: 0.2, h: 0.2 }]]),
    })
    expect(block(s, 'a')).toMatchObject({ x: 0.8, y: 0.5, w: 0.2, h: 0.2 })
  })

  it('does not move locked blocks', () => {
    const locked = initEditorState(layoutOf([{ ...a, locked: true }]))
    const moved = run(
      locked,
      { type: 'select', ids: ['a'] },
      { type: 'setFrames', frames: new Map([['a', { x: 0.5, y: 0.5, w: 0.2, h: 0.2 }]]) },
      { type: 'nudge', dx: 0.01, dy: 0 },
      { type: 'align', edge: 'right' }
    )
    expect(block(moved, 'a')).toMatchObject({ x: a.x, y: a.y })
    expect(moved.past).toEqual([])
  })

  it('nudges the selection, as one undo step while repeating', () => {
    const s = run(start(['a', 'b']), { type: 'nudge', dx: 0.01, dy: 0 }, { type: 'nudge', dx: 0.01, dy: -0.05 })
    expect(block(s, 'a')).toMatchObject({ x: 0.12, y: 0.05 })
    expect(block(s, 'b')).toMatchObject({ x: 0.52, y: 0.35 })
    expect(s.past).toHaveLength(1)
  })

  it('aligns and distributes the selection', () => {
    const aligned = run(start(['a', 'b']), { type: 'align', edge: 'left' })
    expect(block(aligned, 'b').x).toBe(0.1)
    const spread = run(start(['a', 'b', 'c']), { type: 'distribute', axis: 'x' })
    expect(block(spread, 'b').x).toBeCloseTo(0.35)
  })

  it('moves a block forward and backward in the stack', () => {
    const forward = run(start(['a']), { type: 'reorder', direction: 'forward' })
    expect(forward.draft.blocks.map(x => x.id)).toEqual(['b', 'a', 'c'])
    const back = run(start(['a']), { type: 'reorder', direction: 'backward' })
    expect(back).toEqual(start(['a']))
    const two = start(['a', 'b'])
    expect(run(two, { type: 'reorder', direction: 'forward' })).toBe(two)
  })
})

describe('history', () => {
  it('undoes and redoes', () => {
    const edited = run(start(['a']), { type: 'remove' })
    const undone = run(edited, { type: 'undo' })
    expect(undone.draft.blocks.map(x => x.id)).toEqual(['a', 'b', 'c'])
    expect(undone.future).toHaveLength(1)
    const redone = run(undone, { type: 'redo' })
    expect(redone.draft).toBe(edited.draft)
  })

  it('drops the redo steps on a new change', () => {
    const s = run(start(['a']), { type: 'remove' }, { type: 'undo' }, { type: 'select', ids: ['b'] }, { type: 'remove' })
    expect(s.future).toEqual([])
  })

  it('keeps at most HISTORY_LIMIT steps', () => {
    let s = start()
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      s = run(s, { type: 'patch', id: 'a', patch: { size: 5 + (i % 2) } })
    }
    expect(s.past).toHaveLength(HISTORY_LIMIT)
  })

  it('makes Reset undoable and Load a fresh start', () => {
    const edited = run(start(), { type: 'patch', id: 'a', patch: { size: 20 } })
    const reset = run(edited, { type: 'replace', layout: layoutOf([a, b, c]) })
    expect(block(reset, 'a').size).toBe(a.size)
    expect(block(run(reset, { type: 'undo' }), 'a').size).toBe(20)
    const loaded = run(edited, { type: 'load', layout: layoutOf([b]) })
    expect(loaded).toEqual(initEditorState(layoutOf([b])))
  })

  it('drops deleted blocks from the selection on undo', () => {
    const s = run(start(), { type: 'add', block: textBlock({ id: 'd' }) }, { type: 'undo' })
    expect(s.selection).toEqual([])
  })

  it('does nothing with an empty history', () => {
    const s = start()
    expect(run(s, { type: 'undo' })).toBe(s)
    expect(run(s, { type: 'redo' })).toBe(s)
  })
})
```

(`'{c' + '}'` is just `'{c}'` written so a reader doesn't mistake it for a template literal problem; `{c}` is not a valid field, but the reducer does not validate templates: the properties panel only sends valid ones.)

- [ ] **Step 3: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutEditor/editorState.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 4: Implement editorState.ts**

Create `frontend/src/components/LabelLayoutEditor/editorState.ts`:

```ts
/**
 * The layout editor's state: the draft layout, the selected blocks and the
 * undo/redo history. Every committed change (a finished drag, a property, an
 * added or deleted block) records the previous draft; a change that alters
 * nothing records nothing.
 */
import type { Block, IconBlock, LabelLayout, TextBlock } from '../../types/labelLayout'
import { LAYOUT_BOUNDS } from '../../utils/layoutValidation'
import {
  alignFrames,
  clampFrame,
  distributeFrames,
  frameOf,
  newBlockId,
  sameFrame,
  type AlignEdge,
  type Frame,
} from './geometry'

export const HISTORY_LIMIT = 100
/** How far a duplicate sits from its original, as a fraction of the label. */
export const DUPLICATE_OFFSET = 0.03

export interface EditorState {
  draft: LabelLayout
  selection: string[]
  past: LabelLayout[]
  future: LabelLayout[]
  /** The last change's merge key: a next change with the same key joins its undo step. */
  mergeKey: string | null
}

export type BlockPatch =
  | Partial<Omit<TextBlock, 'id' | 'type'>>
  | Partial<Omit<IconBlock, 'id' | 'type'>>
export type LayoutPatch = Partial<Pick<LabelLayout, 'name' | 'gap'>>

export type EditorAction =
  | { type: 'load'; layout: LabelLayout }
  | { type: 'replace'; layout: LabelLayout }
  | { type: 'select'; ids: string[]; additive?: boolean }
  | { type: 'toggleSelect'; id: string }
  | { type: 'add'; block: Block }
  | { type: 'patch'; id: string; patch: BlockPatch; mergeKey?: string }
  | { type: 'setFrames'; frames: ReadonlyMap<string, Frame> }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'remove' }
  | { type: 'duplicate' }
  | { type: 'reorder'; direction: 'forward' | 'backward' }
  | { type: 'align'; edge: AlignEdge }
  | { type: 'distribute'; axis: 'x' | 'y' }
  | { type: 'layout'; patch: LayoutPatch; mergeKey?: string }
  | { type: 'undo' }
  | { type: 'redo' }

export function initEditorState(layout: LabelLayout): EditorState {
  return { draft: layout, selection: [], past: [], future: [], mergeKey: null }
}

/** `selection` without ids `draft` has no block for (the same array when none). */
function prune(selection: string[], draft: LabelLayout): string[] {
  const ids = new Set(draft.blocks.map(b => b.id))
  const kept = selection.filter(id => ids.has(id))
  return kept.length === selection.length ? selection : kept
}

function commit(
  state: EditorState,
  draft: LabelLayout,
  selection: string[] = state.selection,
  mergeKey: string | null = null
): EditorState {
  if (draft === state.draft) {
    if (selection === state.selection) return state
    return { ...state, selection: prune(selection, draft), mergeKey: null }
  }
  const merge = mergeKey !== null && mergeKey === state.mergeKey
  return {
    draft,
    selection: prune(selection, draft),
    past: merge ? state.past : [...state.past, state.draft].slice(-HISTORY_LIMIT),
    future: [],
    mergeKey,
  }
}

/** `draft` with `update` applied to each block: the same object when no block changed. */
function mapBlocks(draft: LabelLayout, update: (block: Block) => Block): LabelLayout {
  let changed = false
  const blocks = draft.blocks.map(block => {
    const next = update(block)
    if (next !== block) changed = true
    return next
  })
  return changed ? { ...draft, blocks } : draft
}

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** The block with the patch's properties it has; the same block when none changes. */
function patchBlock(block: Block, patch: BlockPatch): Block {
  const current = block as unknown as Record<string, unknown>
  let next: Record<string, unknown> | null = null
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'id' || key === 'type' || value === undefined) continue
    if (!Object.prototype.hasOwnProperty.call(current, key)) continue
    if (sameValue(current[key], value)) continue
    next = { ...(next ?? current), [key]: value }
  }
  return next ? (next as unknown as Block) : block
}

function moveBlock(block: Block, frame: Frame): Block {
  const clamped = clampFrame(frame)
  return sameFrame(clamped, frameOf(block)) ? block : { ...block, ...clamped }
}

function union(a: string[], b: string[]): string[] {
  return [...a, ...b.filter(id => !a.includes(id))]
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const { draft } = state
  const selected = new Set(state.selection)
  switch (action.type) {
    case 'load':
      return initEditorState(action.layout)
    case 'replace':
      return commit(state, action.layout)
    case 'select':
      return commit(
        state,
        draft,
        prune(action.additive ? union(state.selection, action.ids) : action.ids, draft)
      )
    case 'toggleSelect':
      return commit(
        state,
        draft,
        selected.has(action.id)
          ? state.selection.filter(id => id !== action.id)
          : prune([...state.selection, action.id], draft)
      )
    case 'add':
      if (draft.blocks.length >= LAYOUT_BOUNDS.blocks.max) return state
      return commit(state, { ...draft, blocks: [...draft.blocks, action.block] }, [action.block.id])
    case 'patch':
      return commit(
        state,
        mapBlocks(draft, b => (b.id === action.id ? patchBlock(b, action.patch) : b)),
        state.selection,
        action.mergeKey ?? null
      )
    case 'setFrames':
      return commit(
        state,
        mapBlocks(draft, b => {
          const frame = action.frames.get(b.id)
          return frame && !b.locked ? moveBlock(b, frame) : b
        })
      )
    case 'nudge':
      return commit(
        state,
        mapBlocks(draft, b =>
          selected.has(b.id) && !b.locked
            ? moveBlock(b, { ...frameOf(b), x: b.x + action.dx, y: b.y + action.dy })
            : b
        ),
        state.selection,
        'nudge'
      )
    case 'remove':
      if (selected.size === 0) return state
      return commit(state, { ...draft, blocks: draft.blocks.filter(b => !selected.has(b.id)) }, [])
    case 'duplicate': {
      const originals = draft.blocks.filter(b => selected.has(b.id))
      if (originals.length === 0) return state
      if (draft.blocks.length + originals.length > LAYOUT_BOUNDS.blocks.max) return state
      const taken = draft.blocks.map(b => b.id)
      const copies = originals.map(original => {
        const id = newBlockId(taken)
        taken.push(id)
        const frame = clampFrame({
          ...frameOf(original),
          x: original.x + DUPLICATE_OFFSET,
          y: original.y + DUPLICATE_OFFSET,
        })
        return { ...original, ...frame, id }
      })
      return commit(
        state,
        { ...draft, blocks: [...draft.blocks, ...copies] },
        copies.map(b => b.id)
      )
    }
    case 'reorder': {
      if (state.selection.length !== 1) return state
      const index = draft.blocks.findIndex(b => b.id === state.selection[0])
      const target = action.direction === 'forward' ? index + 1 : index - 1
      if (index < 0 || target < 0 || target >= draft.blocks.length) return state
      const blocks = [...draft.blocks]
      ;[blocks[index], blocks[target]] = [blocks[target], blocks[index]]
      return commit(state, { ...draft, blocks })
    }
    case 'align':
    case 'distribute': {
      const movable = draft.blocks.filter(b => selected.has(b.id) && !b.locked)
      const frames =
        action.type === 'align'
          ? alignFrames(movable.map(frameOf), action.edge)
          : distributeFrames(movable.map(frameOf), action.axis)
      const byId = new Map(movable.map((b, i) => [b.id, frames[i]]))
      return commit(
        state,
        mapBlocks(draft, b => {
          const frame = byId.get(b.id)
          return frame ? moveBlock(b, frame) : b
        })
      )
    }
    case 'layout': {
      const changed = (Object.keys(action.patch) as (keyof LayoutPatch)[]).some(
        key => action.patch[key] !== undefined && action.patch[key] !== draft[key]
      )
      return commit(
        state,
        changed ? { ...draft, ...action.patch } : draft,
        state.selection,
        action.mergeKey ?? null
      )
    }
    case 'undo': {
      if (state.past.length === 0) return state
      const previous = state.past[state.past.length - 1]
      return {
        draft: previous,
        selection: prune(state.selection, previous),
        past: state.past.slice(0, -1),
        future: [state.draft, ...state.future],
        mergeKey: null,
      }
    }
    case 'redo': {
      if (state.future.length === 0) return state
      const [next, ...rest] = state.future
      return {
        draft: next,
        selection: prune(state.selection, next),
        past: [...state.past, state.draft].slice(-HISTORY_LIMIT),
        future: rest,
        mergeKey: null,
      }
    }
  }
}
```

Behaviour notes the tests pin down: `nudge` always passes merge key `'nudge'`, so holding an arrow key is one undo step; `select` with the same ids returns the same state object; a `patch`/`layout` with no real change records nothing.

- [ ] **Step 5: Run the tests**

Run: `bun run test -- src/components/LabelLayoutEditor && bun run lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/LabelLayoutEditor/editorState.ts frontend/src/components/LabelLayoutEditor/editorState.test.ts frontend/src/components/LabelLayoutEditor/testLayouts.ts
git commit -m "feat(frontend): layout editor state with undo and redo"
```

---

### Task 5: Sample labels and the sets they come from

The canvas shows the layout on a sample label, and every `showWhen` case must be checkable: a sample set plus a label kind (set, rarity divider, letter divider, type divider, Types tab). The app passes the editor its candidate sample sets (the selected sets, plus the set with the longest name); `samples.ts` turns a set and a kind into the label's values and icons, and into the `/generate-pdf` options that print that same label.

**Files:**
- Modify: `frontend/src/types/labelLayout.ts`
- Modify: `frontend/src/utils/labelIcons.ts`
- Modify: `frontend/src/utils/__tests__/labelIcons.test.ts` (create it if `ls frontend/src/utils/__tests__` shows no such file)
- Modify: `frontend/src/components/LabelRender/LabelRender.tsx`
- Modify: `frontend/src/api/client.ts` (export `GeneratePDFOptions`)
- Create: `frontend/src/components/LabelLayoutEditor/samples.ts`
- Create: `frontend/src/components/LabelLayoutEditor/samples.test.ts`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/components/TemplateCustomizer/TemplateCustomizer.tsx`
- Modify: `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.tsx`
- Modify: `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.test.tsx`

**Interfaces:**
- Produces:
  - `interface LayoutSample { id?: string; item: LabelItem; iconUri?: string }` in `types/labelLayout.ts`
  - `iconSizes(icons: LabelIcons | undefined): IconSizes` in `utils/labelIcons.ts`
  - `export interface GeneratePDFOptions` in `api/client.ts` (was private)
  - in `samples.ts`: `SAMPLE_KINDS` (readonly `{ id: SampleKind; label: string }[]`), `type SampleKind = 'set' | 'rarity' | 'letter' | 'typeDivider' | 'types'`, `interface SampleLabel { item: LabelItem; viewMode: LabelViewMode; values: LabelValues; icons: LabelIcons }`, `sampleLabel(sample: LayoutSample, kind: SampleKind): SampleLabel`, `type SampleRequest = Pick<GeneratePDFOptions, 'viewMode' | 'setIds' | 'cardTypeIds' | 'letters' | 'dividerTypes' | 'rarities'>`, `sampleRequest(sample: LayoutSample, kind: SampleKind): SampleRequest | null`
  - `DEFAULT_LAYOUT_SAMPLE: LayoutSample` (was a `LabelItem`) from `LabelLayoutPicker.tsx`; the picker's props `sample`/`sampleIconUri` become `samples: LayoutSample[]`; `TemplateCustomizer`'s `layoutSample`/`layoutSampleIconUri` become `layoutSamples?: LayoutSample[]`

- [ ] **Step 1: Write the failing tests**

Add to the labelIcons test file:

```ts
import { iconSizes } from '../labelIcons'

describe('iconSizes', () => {
  it('lists each icon that will print with its intrinsic size', () => {
    expect(
      iconSizes({
        set_symbol: { uri: 'a', width: 30, height: 20 },
        mana_symbol: { uri: 'b', width: 54, height: 100 },
      })
    ).toEqual({ set_symbol: [30, 20], mana_symbol: [54, 100] })
    expect(iconSizes(undefined)).toEqual({})
  })
})
```

Create `frontend/src/components/LabelLayoutEditor/samples.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { SAMPLE_KINDS, sampleLabel, sampleRequest } from './samples'
import type { LayoutSample } from '../../types/labelLayout'

const set: LayoutSample = {
  id: 'set-uuid',
  item: { name: 'Duskmourn: House of Horror', code: 'dsk', released_at: '2024-09-27', set_type: 'expansion' },
  iconUri: 'data:image/svg+xml,%3Csvg%20viewBox%3D%220%200%2030%2020%22%3E%3C%2Fsvg%3E',
}

describe('sampleLabel', () => {
  it('lists every kind once', () => {
    expect(SAMPLE_KINDS.map(k => k.id)).toEqual(['set', 'rarity', 'letter', 'typeDivider', 'types'])
  })

  it('shows a set label with its icon', () => {
    const label = sampleLabel(set, 'set')
    expect(label.viewMode).toBe('sets')
    expect(label.values).toMatchObject({ name: 'Duskmourn: House of Horror', code: 'DSK', rarity: '' })
    expect(label.icons.set_symbol).toMatchObject({ width: 30, height: 20 })
    expect(label.icons.mana_symbol).toBeUndefined()
  })

  it('adds the divider each kind prints', () => {
    expect(sampleLabel(set, 'rarity').values).toMatchObject({ rarity: 'Mythic', rarity_code: 'M' })
    expect(sampleLabel(set, 'letter').values.letter).toBe('A')
    const typeDivider = sampleLabel(set, 'typeDivider')
    expect(typeDivider.values).toMatchObject({ divider_color: 'Multicolor', divider_type: 'Creature' })
    expect(typeDivider.icons.mana_symbol).toEqual({
      uri: '/mana/mana_multicolor_PW.svg',
      width: 54,
      height: 100,
    })
    expect(typeDivider.icons.set_symbol).toBeDefined()
  })

  it('shows a Types tab label without the set', () => {
    const label = sampleLabel(set, 'types')
    expect(label.viewMode).toBe('types')
    expect(label.values).toMatchObject({ card_type: 'Instant', color: 'Blue', name: '' })
    expect(label.icons.set_symbol).toBeUndefined()
    expect(label.icons.mana_symbol?.uri).toBe('/mana/mana_blue_U.svg')
  })

  it('has no set icon when the set has none', () => {
    expect(sampleLabel({ item: set.item }, 'set').icons).toEqual({})
  })
})

describe('sampleRequest', () => {
  it('asks for the same label', () => {
    expect(sampleRequest(set, 'set')).toEqual({ viewMode: 'sets', setIds: ['set-uuid'] })
    expect(sampleRequest(set, 'rarity')).toEqual({
      viewMode: 'sets',
      setIds: ['set-uuid'],
      rarities: ['mythic'],
    })
    expect(sampleRequest(set, 'letter')).toEqual({
      viewMode: 'sets',
      setIds: ['set-uuid'],
      letters: ['A'],
    })
    expect(sampleRequest(set, 'typeDivider')).toEqual({
      viewMode: 'sets',
      setIds: ['set-uuid'],
      dividerTypes: ['Multicolor:Creature'],
    })
    expect(sampleRequest(set, 'types')).toEqual({ viewMode: 'types', cardTypeIds: ['Blue:Instant'] })
  })

  it('cannot ask for a set without its id', () => {
    expect(sampleRequest({ item: set.item }, 'set')).toBeNull()
    expect(sampleRequest({ item: set.item }, 'types')).not.toBeNull()
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutEditor/samples.test.ts src/utils/__tests__/labelIcons.test.ts`
Expected: FAIL (`iconSizes` and `samples.ts` don't exist).

- [ ] **Step 3: Add the type, iconSizes and the export**

In `frontend/src/types/labelLayout.ts`, append:

```ts
/**
 * A set the layout preview and editor can show. `id` is Scryfall's set id: without
 * it the real PDF can't be requested (the built-in sample has none).
 */
export interface LayoutSample {
  id?: string
  item: LabelItem
  iconUri?: string
}
```

In `frontend/src/utils/labelIcons.ts`, change the first import to `import type { IconFieldId, IconSizes } from '../types/labelLayout'` and append:

```ts
/** The intrinsic size of each icon that will print, as the planner takes them. */
export function iconSizes(icons: LabelIcons | undefined): IconSizes {
  const sizes: IconSizes = {}
  for (const [source, icon] of Object.entries(icons ?? {})) {
    if (icon) sizes[source as IconFieldId] = [icon.width, icon.height]
  }
  return sizes
}
```

In `frontend/src/components/LabelRender/LabelRender.tsx`, replace the `useMemo` body with

```ts
  const ops = useMemo(
    () => planLabel(layout, width, height, values, iconSizes(icons)),
    [layout, width, height, values, icons]
  )
```

and fix its imports: `import type { LabelLayout, LabelValues } from '../../types/labelLayout'` and `import { iconSizes, type LabelIcons } from '../../utils/labelIcons'`.

In `frontend/src/api/client.ts`, change `interface GeneratePDFOptions {` to `export interface GeneratePDFOptions {`.

- [ ] **Step 4: Implement samples.ts**

Create `frontend/src/components/LabelLayoutEditor/samples.ts`:

```ts
/**
 * The labels the editor can preview a layout on: a sample set as each kind of
 * label the app prints, so every showWhen case and fallback can be seen, and the
 * /generate-pdf options that print that same label.
 */
import type { GeneratePDFOptions } from '../../api/client'
import type {
  LabelItem,
  LabelValues,
  LabelViewMode,
  LayoutSample,
} from '../../types/labelLayout'
import { iconFromUri, manaIcon, type LabelIcons } from '../../utils/labelIcons'
import { labelFields, manaColor } from '../../utils/layoutEngine/fields'

export type SampleKind = 'set' | 'rarity' | 'letter' | 'typeDivider' | 'types'

export const SAMPLE_KINDS: readonly { id: SampleKind; label: string }[] = [
  { id: 'set', label: 'Set' },
  { id: 'rarity', label: 'Rarity divider' },
  { id: 'letter', label: 'Letter divider' },
  { id: 'typeDivider', label: 'Type divider' },
  { id: 'types', label: 'Types tab' },
]

// Mythic tints the set icon; Multicolor has the tall mana symbol (54 × 100).
const RARITY = 'mythic'
const LETTER = 'A'
const DIVIDER = { color: 'Multicolor', type: 'Creature' }
const CARD_TYPE = { color: 'Blue', type: 'Instant' }

export interface SampleLabel {
  item: LabelItem
  viewMode: LabelViewMode
  values: LabelValues
  icons: LabelIcons
}

function sampleItem(sample: LayoutSample, kind: SampleKind): LabelItem {
  switch (kind) {
    case 'set':
      return sample.item
    case 'rarity':
      return { ...sample.item, rarity: RARITY }
    case 'letter':
      return { ...sample.item, letter: LETTER }
    case 'typeDivider':
      return { ...sample.item, divider_color: DIVIDER.color, divider_type: DIVIDER.type }
    case 'types':
      return { name: CARD_TYPE.type, type: CARD_TYPE.type, color: CARD_TYPE.color }
  }
}

/** The label the canvas shows for `sample` as a `kind` label: its field values and icons. */
export function sampleLabel(sample: LayoutSample, kind: SampleKind): SampleLabel {
  const viewMode: LabelViewMode = kind === 'types' ? 'types' : 'sets'
  const item = sampleItem(sample, kind)
  const icons: LabelIcons = {}
  if (viewMode === 'sets' && sample.iconUri) icons.set_symbol = iconFromUri(sample.iconUri)
  const color = manaColor(item, viewMode)
  const mana = color ? manaIcon(color) : undefined
  if (mana) icons.mana_symbol = mana
  return { item, viewMode, values: labelFields(item, viewMode), icons }
}

export type SampleRequest = Pick<
  GeneratePDFOptions,
  'viewMode' | 'setIds' | 'cardTypeIds' | 'letters' | 'dividerTypes' | 'rarities'
>

/** The /generate-pdf options that print the same label, or null without a set id. */
export function sampleRequest(sample: LayoutSample, kind: SampleKind): SampleRequest | null {
  if (kind === 'types') {
    return { viewMode: 'types', cardTypeIds: [`${CARD_TYPE.color}:${CARD_TYPE.type}`] }
  }
  if (!sample.id) return null
  const base: SampleRequest = { viewMode: 'sets', setIds: [sample.id] }
  switch (kind) {
    case 'set':
      return base
    case 'rarity':
      return { ...base, rarities: [RARITY] }
    case 'letter':
      return { ...base, letters: [LETTER] }
    case 'typeDivider':
      return { ...base, dividerTypes: [`${DIVIDER.color}:${DIVIDER.type}`] }
  }
}
```

- [ ] **Step 5: Pass sample sets from the app to the picker**

In `frontend/src/App.tsx`:

1. Change `import type { LabelItem } from './types/labelLayout'` to `import type { LayoutSample } from './types/labelLayout'`.
2. Replace the `layoutSample` `useMemo` (and its comment) with:

```tsx
  // The Label Layout card and editor preview the selected sets (resolved against
  // the unfiltered list, like the Matrix sample), then the set with the longest
  // name, which shows how a layout shortens text.
  const layoutSamples = useMemo((): LayoutSample[] => {
    const byId = new Map(rawSets.map(s => [s.id, s]))
    const toSample = (s: MTGSet): LayoutSample => ({
      id: s.id,
      item: s,
      iconUri: setIconsMap?.[s.id] ?? s.icon_svg_uri ?? undefined,
    })
    const samples = selection.selectedSetIds
      .slice(0, MAX_LAYOUT_SAMPLES)
      .flatMap(id => {
        const set = byId.get(id)
        return set ? [toSample(set)] : []
      })
    const longest = rawSets.reduce<MTGSet | undefined>(
      (best, s) => (best && best.name.length >= s.name.length ? best : s),
      undefined
    )
    if (longest && !samples.some(s => s.id === longest.id)) samples.push(toSample(longest))
    return samples
  }, [rawSets, selection.selectedSetIds, setIconsMap])
```

and add near the other module-level constants (above `function App()`):

```tsx
/** The most selected sets offered as layout samples. */
const MAX_LAYOUT_SAMPLES = 20
```

3. In the `<TemplateCustomizer …>` props replace `layoutSample={layoutSample?.item}` and `layoutSampleIconUri={layoutSample?.iconUri}` with `layoutSamples={layoutSamples}`.

In `frontend/src/components/TemplateCustomizer/TemplateCustomizer.tsx`:

1. In `TemplateCustomizerProps` replace the `layoutSample`/`layoutSampleIconUri` props and their comment with:

```ts
  /** Sets the layout preview and editor can show (the first is previewed). */
  layoutSamples?: LayoutSample[]
```

2. Replace `layoutSample,` and `layoutSampleIconUri,` in the destructuring with `layoutSamples,`; change the type import of `LabelItem` to `LayoutSample` (drop `LabelItem` if nothing else uses it).
3. Replace the picker's props `sample={layoutSample ?? DEFAULT_LAYOUT_SAMPLE}` and `sampleIconUri={layoutSampleIconUri}` with `samples={layoutSamples ?? []}`, and remove `DEFAULT_LAYOUT_SAMPLE` from the picker import.

In `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.tsx`:

1. Imports: replace `type LabelItem` with `type LayoutSample` in the types import; remove the `labelFields` and `iconFromUri, type LabelIcons` imports; add `import { sampleLabel } from '../LabelLayoutEditor/samples'`.
2. Replace `DEFAULT_LAYOUT_SAMPLE` with:

```ts
/** The label previewed when the app has no sets yet: a long name shows the fitting rules. */
// eslint-disable-next-line react-refresh/only-export-components -- a constant tied to this picker
export const DEFAULT_LAYOUT_SAMPLE: LayoutSample = {
  item: {
    name: 'Duskmourn: House of Horror',
    code: 'dsk',
    released_at: '2024-09-27',
    set_type: 'expansion',
  },
}
```

3. In `LabelLayoutPickerProps` replace `sample: LabelItem` and `sampleIconUri?: string` with:

```ts
  /** Sets to preview; the first is shown, or DEFAULT_LAYOUT_SAMPLE when there are none. */
  samples: LayoutSample[]
```

and destructure `samples` instead of `sample, sampleIconUri`.

4. Replace the `values` and `icons` `useMemo`s with:

```ts
  const sample = samples[0] ?? DEFAULT_LAYOUT_SAMPLE
  const { values, icons } = useMemo(() => sampleLabel(sample, 'set'), [sample])
```

In `LabelLayoutPicker.test.tsx` replace every `sample={DEFAULT_LAYOUT_SAMPLE}` with `samples={[]}` and drop `DEFAULT_LAYOUT_SAMPLE` from its import if unused. Add one test:

```tsx
  it('previews the first sample set with its icon', () => {
    const hook = renderHook(() => useLabelLayouts())
    const view = render(
      <LabelLayoutPicker
        api={hook.result.current}
        geometry={geometry}
        samples={[
          { id: 's', item: { name: 'Bloomburrow', code: 'blb', released_at: '2024-08-02' }, iconUri: 'data:image/svg+xml,%3Csvg%20viewBox%3D%220%200%2010%2010%22%3E%3C%2Fsvg%3E' },
        ]}
      />
    )
    const texts = [...view.container.querySelectorAll('text')].map(t => t.textContent)
    expect(texts[0]).toBe('Bloomburrow')
    expect(view.container.querySelector('image')).not.toBeNull()
  })
```

- [ ] **Step 6: Run the tests, the type check and lint**

Run: `bun run test && bun run lint && bunx tsc -b`
Expected: all PASS. (`tsc -b` is what `bun run build` runs first; if the project uses another type-check command, `bun run build` covers it.)

- [ ] **Step 7: Commit**

```bash
git add frontend/src
git commit -m "feat(frontend): sample labels for every label kind"
```

---

### Task 6: Field catalog and palette

The left column lists every field, grouped as in the spec, plus *Free text*. Dragging a field onto the canvas creates a block where it is dropped; clicking adds one in the middle of the label, or, while a template input has focus, inserts the field's token at the caret.

**Files:**
- Create: `frontend/src/components/LabelLayoutEditor/fieldCatalog.ts`
- Create: `frontend/src/components/LabelLayoutEditor/fieldCatalog.test.ts`
- Create: `frontend/src/components/LabelLayoutEditor/FieldPalette.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/FieldPalette.test.tsx`

**Interfaces:**
- Consumes: `frameAt`, `Point` (Task 3).
- Produces (fieldCatalog.ts): `FREE_TEXT = 'free_text'`, `type PaletteFieldId = FieldId | typeof FREE_TEXT`, `FIELD_LABELS: Record<FieldId, string>`, `PALETTE_GROUPS: readonly { title: string; fields: readonly PaletteFieldId[] }[]`, `paletteLabel(id: PaletteFieldId): string`, `isPaletteField(value: string): value is PaletteFieldId`, `fieldToken(field: PaletteFieldId): string | null`, `FONT_LABELS: Record<FontId, string>`, `OVERFLOW_LABELS: Record<Overflow, string>`, `NEW_TEXT_SIZE`, `NEW_ICON_SIZE`, `newBlock(field: PaletteFieldId, at: Point, id: string): Block`.
- Produces (FieldPalette.tsx): `FIELD_MIME = 'application/x-mtg-label-field'`, `type InsertTarget = ((token: string) => void) | null`, `FieldPalette({ onAdd, insertRef }: { onAdd: (field: PaletteFieldId) => void; insertRef: RefObject<InsertTarget> })`.

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/components/LabelLayoutEditor/fieldCatalog.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  FIELD_LABELS,
  FONT_LABELS,
  FREE_TEXT,
  fieldToken,
  isPaletteField,
  newBlock,
  PALETTE_GROUPS,
} from './fieldCatalog'
import { FONT_IDS, ICON_FIELD_IDS, TEXT_FIELD_IDS } from '../../types/labelLayout'
import { validateLayout } from '../../utils/layoutValidation'

describe('field catalog', () => {
  it('lists every field once, plus free text', () => {
    const listed = PALETTE_GROUPS.flatMap(g => g.fields)
    expect([...listed].sort()).toEqual([...TEXT_FIELD_IDS, ...ICON_FIELD_IDS, FREE_TEXT].sort())
    expect(PALETTE_GROUPS.map(g => g.title)).toEqual(['Set', 'Divider', 'Card type', 'Icon', 'Other'])
  })

  it('names every field and font', () => {
    for (const id of [...TEXT_FIELD_IDS, ...ICON_FIELD_IDS]) expect(FIELD_LABELS[id]).toBeTruthy()
    for (const id of FONT_IDS) expect(FONT_LABELS[id]).toBeTruthy()
  })

  it('recognises palette field ids', () => {
    expect(isPaletteField('code')).toBe(true)
    expect(isPaletteField('mana_symbol')).toBe(true)
    expect(isPaletteField(FREE_TEXT)).toBe(true)
    expect(isPaletteField('toString')).toBe(false)
  })

  it('gives text fields a token', () => {
    expect(fieldToken('released')).toBe('{released}')
    expect(fieldToken('set_symbol')).toBeNull()
    expect(fieldToken(FREE_TEXT)).toBeNull()
  })
})

describe('newBlock', () => {
  it('makes a text block for a text field, centred on the point', () => {
    expect(newBlock('code', { x: 0.5, y: 0.5 }, 'b-1')).toEqual({
      id: 'b-1',
      type: 'text',
      x: 0.25,
      y: 0.375,
      w: 0.5,
      h: 0.25,
      align: 'left',
      valign: 'top',
      showWhen: [],
      locked: false,
      text: '{code}',
      fallbacks: [],
      font: 'SourceSansProRegular',
      size: 10,
      minSize: 6,
      uppercase: false,
      overflow: 'shrink',
      lineHeight: 1.2,
      avoid: true,
    })
  })

  it('makes an icon block for an icon field and plain text for free text', () => {
    expect(newBlock('mana_symbol', { x: 0, y: 0 }, 'b-2')).toMatchObject({
      type: 'icon',
      source: 'mana_symbol',
      x: 0,
      y: 0,
      w: 0.2,
      h: 0.4,
      align: 'center',
      valign: 'middle',
    })
    expect(newBlock(FREE_TEXT, { x: 0.5, y: 0.5 }, 'b-3')).toMatchObject({ text: 'Text' })
  })

  it('makes blocks the validator accepts', () => {
    const blocks = [...TEXT_FIELD_IDS, ...ICON_FIELD_IDS, FREE_TEXT].map((f, i) =>
      newBlock(f, { x: 0.9, y: 0.9 }, `b-${i}`)
    )
    const result = validateLayout({ version: 1, id: 'x', name: 'X', gap: 5, blocks })
    expect(result).toEqual({ ok: true, layout: { version: 1, id: 'x', name: 'X', gap: 5, blocks } })
  })
})
```

Create `frontend/src/components/LabelLayoutEditor/FieldPalette.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FIELD_MIME, FieldPalette, type InsertTarget } from './FieldPalette'

function setup(insert: InsertTarget = null) {
  const onAdd = vi.fn()
  const insertRef = createRef<InsertTarget>() as { current: InsertTarget }
  insertRef.current = insert
  render(<FieldPalette onAdd={onAdd} insertRef={insertRef} />)
  return { onAdd }
}

describe('FieldPalette', () => {
  it('lists the fields in groups', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Divider' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set code' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Free text' })).toBeInTheDocument()
  })

  it('adds a block when clicked', async () => {
    const { onAdd } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Set code' }))
    expect(onAdd).toHaveBeenCalledWith('code')
  })

  it('inserts the token into a focused template instead', async () => {
    const insert = vi.fn()
    const { onAdd } = setup(insert)
    await userEvent.click(screen.getByRole('button', { name: 'Release date' }))
    expect(insert).toHaveBeenCalledWith('{released}')
    expect(onAdd).not.toHaveBeenCalled()
  })

  it('still adds icons while a template is focused', async () => {
    const insert = vi.fn()
    const { onAdd } = setup(insert)
    await userEvent.click(screen.getByRole('button', { name: 'Set symbol' }))
    expect(onAdd).toHaveBeenCalledWith('set_symbol')
    expect(insert).not.toHaveBeenCalled()
  })

  it('carries the field when dragged', () => {
    setup()
    const setData = vi.fn()
    fireEvent.dragStart(screen.getByRole('button', { name: 'Mana symbol' }), {
      dataTransfer: { setData, effectAllowed: '' },
    })
    expect(setData).toHaveBeenCalledWith(FIELD_MIME, 'mana_symbol')
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutEditor/fieldCatalog.test.ts src/components/LabelLayoutEditor/FieldPalette.test.tsx`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement fieldCatalog.ts**

Create `frontend/src/components/LabelLayoutEditor/fieldCatalog.ts`:

```ts
/** What the editor calls each field, font and overflow mode, and how new blocks start. */
import type {
  Block,
  FieldId,
  FontId,
  IconFieldId,
  Overflow,
} from '../../types/labelLayout'
import { isIconField, isTextField } from '../../utils/layoutEngine/template'
import { frameAt, type Point } from './geometry'

export const FREE_TEXT = 'free_text'
export type PaletteFieldId = FieldId | typeof FREE_TEXT

export const FIELD_LABELS: Record<FieldId, string> = {
  name: 'Set name',
  short_name: 'Short set name',
  code: 'Set code',
  released: 'Release date',
  set_type: 'Set type',
  card_count: 'Card count',
  rarity: 'Rarity',
  rarity_code: 'Rarity letter',
  letter: 'Divider letter',
  divider_color: 'Divider color',
  divider_type: 'Divider type',
  card_type: 'Card type',
  color: 'Color',
  set_symbol: 'Set symbol',
  mana_symbol: 'Mana symbol',
}

export const PALETTE_GROUPS: readonly { title: string; fields: readonly PaletteFieldId[] }[] = [
  { title: 'Set', fields: ['name', 'short_name', 'code', 'released', 'set_type', 'card_count'] },
  { title: 'Divider', fields: ['rarity', 'rarity_code', 'letter', 'divider_color', 'divider_type'] },
  { title: 'Card type', fields: ['card_type', 'color'] },
  { title: 'Icon', fields: ['set_symbol', 'mana_symbol'] },
  { title: 'Other', fields: [FREE_TEXT] },
]

export function paletteLabel(id: PaletteFieldId): string {
  return id === FREE_TEXT ? 'Free text' : FIELD_LABELS[id]
}

export function isPaletteField(value: string): value is PaletteFieldId {
  return value === FREE_TEXT || isTextField(value) || isIconField(value)
}

const isIcon = (id: PaletteFieldId): id is IconFieldId => id !== FREE_TEXT && isIconField(id)

/** The token a field inserts into a template; icons and free text have none. */
export function fieldToken(field: PaletteFieldId): string | null {
  return field === FREE_TEXT || isIcon(field) ? null : `{${field}}`
}

export const FONT_LABELS: Record<FontId, string> = {
  EBGaramondBold: 'EB Garamond Bold',
  EBGaramondRegular: 'EB Garamond',
  EBGaramondItalic: 'EB Garamond Italic',
  SourceSansProRegular: 'Source Sans Pro',
  SourceSans3Bold: 'Source Sans 3 Bold',
  CinzelBold: 'Cinzel Bold',
  OswaldRegular: 'Oswald',
  LibreBaskervilleRegular: 'Libre Baskerville',
  InterRegular: 'Inter',
  JetBrainsMonoRegular: 'JetBrains Mono',
}

export const OVERFLOW_LABELS: Record<Overflow, string> = {
  shrink: 'Shrink to fit',
  fit: 'Fill the box',
  truncate: 'Cut off with ...',
  wrap: 'Wrap onto lines',
  hide: 'Hide if too long',
}

/** A new block's size, as fractions of the label. */
export const NEW_TEXT_SIZE = { w: 0.5, h: 0.25 }
export const NEW_ICON_SIZE = { w: 0.2, h: 0.4 }

/** A new block for `field`, centred on `at` (label fractions). */
export function newBlock(field: PaletteFieldId, at: Point, id: string): Block {
  const common = { id, showWhen: [], locked: false }
  if (isIcon(field)) {
    return {
      ...common,
      ...frameAt(at, NEW_ICON_SIZE.w, NEW_ICON_SIZE.h),
      type: 'icon',
      source: field,
      align: 'center',
      valign: 'middle',
    }
  }
  return {
    ...common,
    ...frameAt(at, NEW_TEXT_SIZE.w, NEW_TEXT_SIZE.h),
    type: 'text',
    align: 'left',
    valign: 'top',
    text: field === FREE_TEXT ? 'Text' : `{${field}}`,
    fallbacks: [],
    font: 'SourceSansProRegular',
    size: 10,
    minSize: 6,
    uppercase: false,
    overflow: 'shrink',
    lineHeight: 1.2,
    avoid: true,
  }
}
```

The test expects keys in a fixed order only through `toEqual`, which ignores key order.

- [ ] **Step 4: Implement FieldPalette.tsx**

Create `frontend/src/components/LabelLayoutEditor/FieldPalette.tsx`:

```tsx
import type { RefObject } from 'react'
import { fieldToken, PALETTE_GROUPS, paletteLabel, type PaletteFieldId } from './fieldCatalog'

/** The drag data type that carries a palette field onto the canvas. */
export const FIELD_MIME = 'application/x-mtg-label-field'

/** Inserts a token at the caret of the focused template input; null when none has focus. */
export type InsertTarget = ((token: string) => void) | null

interface FieldPaletteProps {
  onAdd: (field: PaletteFieldId) => void
  insertRef: RefObject<InsertTarget>
}

/**
 * The fields a layout can show. Drag one onto the label, or click it: a click adds
 * a block in the middle of the label, or, while a template input has focus,
 * inserts the field's token at its caret.
 */
export function FieldPalette({ onAdd, insertRef }: FieldPaletteProps) {
  return (
    <nav aria-label="Fields" className="flex flex-col gap-3">
      {PALETTE_GROUPS.map(group => (
        <section key={group.title}>
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-mtg-text-muted">
            {group.title}
          </h3>
          <ul className="flex flex-wrap gap-1.5">
            {group.fields.map(field => (
              <li key={field}>
                <button
                  type="button"
                  draggable
                  // Keep focus in the template input the click will insert into.
                  onMouseDown={e => {
                    if (insertRef.current && fieldToken(field)) e.preventDefault()
                  }}
                  onDragStart={e => {
                    e.dataTransfer.setData(FIELD_MIME, field)
                    e.dataTransfer.effectAllowed = 'copy'
                  }}
                  onClick={() => {
                    const token = fieldToken(field)
                    const insert = insertRef.current
                    if (token && insert) insert(token)
                    else onAdd(field)
                  }}
                  className="rounded border border-mtg-border bg-mtg-input-bg px-2 py-1 text-xs text-mtg-text hover:bg-mtg-hover-bg cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent"
                >
                  {paletteLabel(field)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  )
}
```

- [ ] **Step 5: Run the tests and lint**

Run: `bun run test -- src/components/LabelLayoutEditor && bun run lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/LabelLayoutEditor/fieldCatalog.ts frontend/src/components/LabelLayoutEditor/fieldCatalog.test.ts frontend/src/components/LabelLayoutEditor/FieldPalette.tsx frontend/src/components/LabelLayoutEditor/FieldPalette.test.tsx
git commit -m "feat(frontend): field palette for the layout editor"
```

---

### Task 7: The canvas

The label at the chosen zoom, drawn by `LabelRender` with the sample label, with an invisible frame over each block: dashed outline, click to select (Shift toggles), Enter/Space to select from the keyboard. react-moveable drags and resizes the selected frames with snapping (label edges and centre lines, other blocks' edges and centres; Alt turns it off) and keeps them inside the label; react-selecto selects by rubber band. A finished drag or resize is measured from the DOM and committed as one `setFrames` action. Palette fields dropped on the canvas become blocks at the drop point.

How the DOM and React share the frames: frames are positioned in percentages (`left/top/width/height`), so zoom changes need no re-render. While dragging, react-moveable writes `transform`/`width`/`height` straight onto the element (`onRender`); at the end the element is measured, its style is set back to the committed percentages with no transform, and the action is dispatched. React then renders the same percentages, so its next diff finds nothing to change and the DOM and state agree.

**Files:**
- Modify: `frontend/package.json`, `frontend/bun.lock` (via `bun add`)
- Create: `frontend/src/components/LabelLayoutEditor/EditorCanvas.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/EditorCanvas.test.tsx`

**Interfaces:**
- Consumes: `EditorAction` (Task 4); `frameFromRect`, `pointIn`, `Frame`, `Point` (Task 3); `SampleLabel` (Task 5); `FIELD_MIME` (Task 6); `isPaletteField`, `paletteLabel`, `PaletteFieldId` (Task 6); `iconSizes` (Task 5).
- Produces: `type Zoom = 'fit' | number`, `ZOOMS: Zoom[]` (`['fit', 1, 1.5, 2, 3, 4]`), and

```ts
interface EditorCanvasProps {
  layout: LabelLayout
  selection: string[]
  dispatch: Dispatch<EditorAction>
  /** Label size in points. */
  width: number
  height: number
  sample: SampleLabel
  zoom: Zoom
  showHidden: boolean
  onDropField: (field: PaletteFieldId, at: Point) => void
}
export function EditorCanvas(props: EditorCanvasProps): JSX.Element
```

- [ ] **Step 1: Add the libraries**

Run (in `frontend/`): `bun add react-moveable@^0.56.0 react-selecto@^1.26.3`
Expected: both in `dependencies` of `package.json`, `bun.lock` updated.

(Both were checked with React 19 while writing this plan: they render with `react-dom/server`, use no `findDOMNode`, and their `defaultProps` are on class components, which React 19 still supports. The real-browser check is Task 14.)

- [ ] **Step 2: Write the failing tests**

Create `frontend/src/components/LabelLayoutEditor/EditorCanvas.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { useReducer } from 'react'
import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { EditorCanvas } from './EditorCanvas'
import { editorReducer, initEditorState } from './editorState'
import { sampleLabel } from './samples'
import { FIELD_MIME } from './FieldPalette'
import { iconBlock, layoutOf, textBlock } from './testLayouts'
import type { LabelLayout } from '../../types/labelLayout'

// jsdom can't lay anything out: the drag libraries are covered by the browser check.
vi.mock('react-moveable', () => ({ default: () => null }))
vi.mock('react-selecto', () => ({ default: () => null }))

const sample = sampleLabel(
  { id: 's', item: { name: 'Bloomburrow', code: 'blb', released_at: '2024-08-02' } },
  'set'
)
const layout = layoutOf([
  textBlock({ id: 'name', text: '{name}', x: 0, y: 0, w: 0.6, h: 0.4 }),
  textBlock({ id: 'letter', text: '{letter}', x: 0.6, y: 0, w: 0.3, h: 0.4 }),
  iconBlock({ id: 'icon', source: 'set_symbol' }),
])

function Harness({
  initial = layout,
  showHidden = false,
  onDropField = vi.fn(),
}: {
  initial?: LabelLayout
  showHidden?: boolean
  onDropField?: () => void
}) {
  const [state, dispatch] = useReducer(editorReducer, initial, initEditorState)
  return (
    <>
      <EditorCanvas
        layout={state.draft}
        selection={state.selection}
        dispatch={dispatch}
        width={189}
        height={72}
        sample={sample}
        zoom={1}
        showHidden={showHidden}
        onDropField={onDropField}
      />
      <output data-testid="selection">{state.selection.join(',')}</output>
    </>
  )
}

const selection = () => screen.getByTestId('selection').textContent
const frame = (name: RegExp) => screen.getByRole('button', { name })

describe('EditorCanvas', () => {
  it('draws the sample label and a frame per printed block', () => {
    render(<Harness />)
    expect(screen.getByText('Bloomburrow')).toBeInTheDocument()
    expect(frame(/Text block: \{name\}/)).toBeInTheDocument()
    // No letter on a set label, and no icon without one: both are hidden.
    expect(screen.queryByRole('button', { name: /\{letter\}/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Icon block/ })).not.toBeInTheDocument()
  })

  it('shows hidden blocks faded when asked', () => {
    render(<Harness showHidden />)
    expect(frame(/Text block: \{letter\} \(hidden for this sample\)/)).toBeInTheDocument()
    expect(frame(/Icon block: Set symbol \(hidden for this sample\)/)).toBeInTheDocument()
  })

  it('positions frames in percentages of the label', () => {
    render(<Harness />)
    expect(frame(/\{name\}/)).toHaveStyle({ left: '0%', top: '0%', width: '60%', height: '40%' })
  })

  it('selects on press, toggles with Shift, and clears on the empty label', () => {
    render(<Harness showHidden />)
    fireEvent.pointerDown(frame(/\{name\}/))
    expect(selection()).toBe('name')
    fireEvent.pointerDown(frame(/\{letter\}/), { shiftKey: true })
    expect(selection()).toBe('name,letter')
    // Pressing a selected block keeps the group, so it can be dragged together.
    fireEvent.pointerDown(frame(/\{name\}/))
    expect(selection()).toBe('name,letter')
    fireEvent.pointerDown(frame(/\{letter\}/), { shiftKey: true })
    expect(selection()).toBe('name')
    fireEvent.pointerDown(screen.getByTestId('label-surface'))
    expect(selection()).toBe('')
  })

  it('selects from the keyboard', () => {
    render(<Harness />)
    fireEvent.keyDown(frame(/\{name\}/), { key: 'Enter' })
    expect(selection()).toBe('name')
    expect(frame(/\{name\}/)).toHaveAttribute('aria-pressed', 'true')
  })

  it('turns a dropped palette field into a block at the drop point', () => {
    const onDropField = vi.fn()
    render(<Harness onDropField={onDropField} />)
    const surface = screen.getByTestId('label-surface')
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect
    const area = screen.getByTestId('canvas-area')
    const dataTransfer = { types: [FIELD_MIME], getData: () => 'code', dropEffect: '' }
    fireEvent.dragOver(area, { dataTransfer })
    // jsdom has no DragEvent, so a drop is a plain Event: give it the pointer position.
    const drop = createEvent.drop(area, { dataTransfer })
    Object.defineProperties(drop, { clientX: { value: 50 }, clientY: { value: 25 } })
    fireEvent(area, drop)
    expect(onDropField).toHaveBeenCalledWith('code', { x: 0.25, y: 0.25 })
  })

  it('ignores drops that are not palette fields', () => {
    const onDropField = vi.fn()
    render(<Harness onDropField={onDropField} />)
    const dataTransfer = { types: ['Files'], getData: () => 'evil', dropEffect: '' }
    fireEvent.drop(screen.getByTestId('canvas-area'), { dataTransfer })
    expect(onDropField).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 3: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutEditor/EditorCanvas.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 4: Implement EditorCanvas.tsx**

Create `frontend/src/components/LabelLayoutEditor/EditorCanvas.tsx`:

```tsx
import { useEffect, useMemo, useRef, useState, type Dispatch } from 'react'
import Moveable, { type OnRender, type OnRenderGroup } from 'react-moveable'
import Selecto from 'react-selecto'
import type { Block, LabelLayout } from '../../types/labelLayout'
import { iconSizes } from '../../utils/labelIcons'
import { planLabel } from '../../utils/layoutEngine/planner'
import { LabelRender } from '../LabelRender/LabelRender'
import type { EditorAction } from './editorState'
import { isPaletteField, paletteLabel, type PaletteFieldId } from './fieldCatalog'
import { FIELD_MIME } from './FieldPalette'
import { frameFromRect, pointIn, type Frame, type Point } from './geometry'
import type { SampleLabel } from './samples'

export type Zoom = 'fit' | number
export const ZOOMS: Zoom[] = ['fit', 1, 1.5, 2, 3, 4]

// 100 % shows the label at its printed size: 96 CSS px per inch, 72 pt per inch.
const PX_PER_PT = 96 / 72
const FIT_PADDING = 48
const SNAP_DIRECTIONS = { left: true, top: true, right: true, bottom: true, center: true, middle: true }
const BOUNDS = { left: 0, top: 0, right: 0, bottom: 0, position: 'css' as const }

interface EditorCanvasProps {
  layout: LabelLayout
  selection: string[]
  dispatch: Dispatch<EditorAction>
  /** Label size in points. */
  width: number
  height: number
  sample: SampleLabel
  zoom: Zoom
  showHidden: boolean
  onDropField: (field: PaletteFieldId, at: Point) => void
}

const pct = (n: number) => `${n * 100}%`

function frameStyle(f: Frame) {
  return { left: pct(f.x), top: pct(f.y), width: pct(f.w), height: pct(f.h) }
}

function caption(block: Block): string {
  return block.type === 'icon' ? paletteLabel(block.source) : block.text
}

/** The label being edited: the sample drawn as it prints, with a frame over each block. */
export function EditorCanvas({
  layout,
  selection,
  dispatch,
  width,
  height,
  sample,
  zoom,
  showHidden,
  onDropField,
}: EditorCanvasProps) {
  const [area, setArea] = useState<HTMLDivElement | null>(null)
  const [areaSize, setAreaSize] = useState({ width: 0, height: 0 })
  const [snap, setSnap] = useState(true)
  const surfaceRef = useRef<HTMLDivElement>(null)
  const moveableRef = useRef<Moveable>(null)
  const frames = useRef(new Map<string, HTMLDivElement>())

  useEffect(() => {
    if (!area || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) =>
      setAreaSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    )
    observer.observe(area)
    return () => observer.disconnect()
  }, [area])

  // Alt held: no snapping, for fine placement.
  useEffect(() => {
    const update = (e: KeyboardEvent) => setSnap(!e.altKey)
    const reset = () => setSnap(true)
    window.addEventListener('keydown', update)
    window.addEventListener('keyup', update)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', update)
      window.removeEventListener('keyup', update)
      window.removeEventListener('blur', reset)
    }
  }, [])

  const scale =
    zoom === 'fit'
      ? areaSize.width > 0
        ? Math.max(
            0.1,
            Math.min(
              (areaSize.width - FIT_PADDING) / width,
              (areaSize.height - FIT_PADDING) / height
            )
          )
        : PX_PER_PT
      : zoom * PX_PER_PT
  const labelPx = { width: width * scale, height: height * scale }

  const printed = useMemo(() => {
    const ops = planLabel(layout, width, height, sample.values, iconSizes(sample.icons))
    return new Set(ops.map(op => op.blockId))
  }, [layout, width, height, sample])

  // Functions, so Moveable reads the elements when it needs them, not during render.
  const targets = useMemo(
    () => selection.map(id => () => frames.current.get(id) ?? null),
    [selection]
  )
  const guides = useMemo(
    () =>
      layout.blocks
        .filter(b => !selection.includes(b.id))
        .map(b => () => frames.current.get(b.id) ?? null),
    [layout.blocks, selection]
  )
  const lockedSelected = layout.blocks.some(b => b.locked && selection.includes(b.id))

  // Frames move when the layout or zoom changes: Moveable's box must follow.
  useEffect(() => {
    moveableRef.current?.updateRect()
  }, [layout, scale])

  /** Measure dragged frames, hand them back to React, and commit them. */
  const commit = (elements: (HTMLElement | SVGElement)[]) => {
    const surface = surfaceRef.current
    if (!surface) return
    const box = surface.getBoundingClientRect()
    const moved = new Map<string, Frame>()
    for (const element of elements) {
      const id = element.dataset.blockId
      if (!id) continue
      const frame = frameFromRect(element.getBoundingClientRect(), box)
      element.style.transform = ''
      Object.assign(element.style, frameStyle(frame))
      moved.set(id, frame)
    }
    if (moved.size > 0) dispatch({ type: 'setFrames', frames: moved })
  }

  const select = (id: string, shiftKey: boolean, nativeEvent?: PointerEvent) => {
    const selected = selection.includes(id)
    if (shiftKey) return dispatch({ type: 'toggleSelect', id })
    if (selected) return
    dispatch({ type: 'select', ids: [id] })
    // Start dragging in the same press, once Moveable has the new target.
    const moveable = moveableRef.current
    if (nativeEvent && moveable) {
      void moveable.waitToChangeTarget().then(() => moveable.dragStart(nativeEvent))
    }
  }

  return (
    <div
      ref={setArea}
      data-testid="canvas-area"
      className="relative flex h-full min-h-[240px] overflow-auto rounded border border-mtg-border bg-mtg-bg"
      onDragOver={e => {
        if (e.dataTransfer.types.includes(FIELD_MIME)) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDrop={e => {
        const field = e.dataTransfer.getData(FIELD_MIME)
        const surface = surfaceRef.current
        if (!surface || !isPaletteField(field)) return
        e.preventDefault()
        onDropField(field, pointIn(e.clientX, e.clientY, surface.getBoundingClientRect()))
      }}
    >
      <div className="m-auto p-6">
        <div
          ref={surfaceRef}
          data-testid="label-surface"
          className="relative bg-white outline outline-1 outline-gray-300"
          style={labelPx}
          onPointerDown={e => {
            const target = e.target as Element
            if (!e.shiftKey && !target.closest('.layout-block, .moveable-control-box')) {
              dispatch({ type: 'select', ids: [] })
            }
          }}
        >
          <LabelRender
            layout={layout}
            width={width}
            height={height}
            values={sample.values}
            icons={sample.icons}
            scale={scale}
            className="pointer-events-none absolute inset-0"
          />
          {layout.blocks.map(block => {
            const shown = printed.has(block.id)
            if (!shown && !showHidden) return null
            const selected = selection.includes(block.id)
            const kind = block.type === 'icon' ? 'Icon' : 'Text'
            return (
              <div
                key={block.id}
                ref={element => {
                  if (element) frames.current.set(block.id, element)
                  else frames.current.delete(block.id)
                }}
                data-block-id={block.id}
                role="button"
                tabIndex={0}
                aria-pressed={selected}
                aria-label={`${kind} block: ${caption(block)}${shown ? '' : ' (hidden for this sample)'}`}
                className={`layout-block absolute box-border cursor-move border border-dashed focus-visible:outline-2 focus-visible:outline-mtg-accent ${
                  selected ? 'border-transparent' : 'border-sky-500/70'
                } ${shown ? '' : 'bg-sky-100/40 opacity-50'}`}
                style={frameStyle(block)}
                onPointerDown={e => select(block.id, e.shiftKey, e.nativeEvent)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    select(block.id, e.shiftKey)
                  }
                }}
              >
                {!shown && (
                  <span className="pointer-events-none absolute left-0.5 top-0 max-w-full truncate text-[10px] leading-tight text-sky-900">
                    {caption(block)}
                  </span>
                )}
              </div>
            )
          })}
          <Moveable
            ref={moveableRef}
            target={targets}
            draggable={!lockedSelected}
            resizable={!lockedSelected}
            keepRatio={false}
            origin={false}
            throttleDrag={0}
            throttleResize={0}
            snappable={snap}
            snapThreshold={5}
            isDisplaySnapDigit={false}
            snapDirections={SNAP_DIRECTIONS}
            elementSnapDirections={SNAP_DIRECTIONS}
            elementGuidelines={guides}
            verticalGuidelines={[0, labelPx.width / 2, labelPx.width]}
            horizontalGuidelines={[0, labelPx.height / 2, labelPx.height]}
            bounds={BOUNDS}
            onRender={(e: OnRender) => {
              e.target.style.cssText += e.cssText
            }}
            onRenderGroup={(e: OnRenderGroup) => {
              for (const event of e.events) event.target.style.cssText += event.cssText
            }}
            onRenderEnd={e => {
              if (e.isDrag) commit([e.target])
            }}
            onRenderGroupEnd={e => {
              if (e.isDrag) commit(e.targets)
            }}
          />
        </div>
      </div>
      {area && (
        <Selecto
          container={area}
          dragContainer={area}
          selectableTargets={['.layout-block']}
          selectByClick={false}
          selectFromInside={false}
          hitRate={0}
          ratio={0}
          onDragStart={e => {
            const target = e.inputEvent.target as Element
            const moveable = moveableRef.current
            if (target.closest('.layout-block') || (moveable && moveable.isMoveableElement(target))) {
              e.stop()
            }
          }}
          onSelectEnd={e => {
            const ids = e.selected.flatMap(element => {
              const id = (element as HTMLElement).dataset.blockId
              return id ? [id] : []
            })
            if (ids.length > 0 || !e.inputEvent.shiftKey) {
              dispatch({ type: 'select', ids, additive: Boolean(e.inputEvent.shiftKey) })
            }
          }}
        />
      )}
    </div>
  )
}
```

If `tsc` reports that `waitToChangeTarget`, `dragStart`, `isMoveableElement` or `updateRect` is missing on the `Moveable` ref type, they are declared on react-moveable's `MoveableInterface` (all four exist at runtime); type the ref as `useRef<Moveable & MoveableInterface>(null)` with `import type { MoveableInterface } from 'react-moveable'` rather than casting at each call. If `Object.assign(element.style, …)` is rejected for `SVGElement`, narrow with `if (!(element instanceof HTMLElement)) continue`. Do not change the behaviour.

- [ ] **Step 5: Run the tests, lint and build**

Run: `bun run test -- src/components/LabelLayoutEditor && bun run lint && bun run build`
Expected: PASS; build succeeds (the editor isn't imported by the app yet, so bundle checks wait for Task 13).

- [ ] **Step 6: Commit**

```bash
git add frontend/package.json frontend/bun.lock frontend/src/components/LabelLayoutEditor/EditorCanvas.tsx frontend/src/components/LabelLayoutEditor/EditorCanvas.test.tsx
git commit -m "feat(frontend): layout editor canvas with drag, resize and snapping"
```

---

### Task 8: Form controls and text block properties

Shared controls for the properties panel, and the text-block section: template with field chips (palette clicks insert at the caret), fallbacks (add, remove, reorder), font, size, minimum size, overflow, line height (wrap only), UPPERCASE and "flow around blocks above". Inputs commit only valid values: an invalid template stays in its input with the error under it, and the layout keeps the last valid one.

**Files:**
- Create: `frontend/src/components/LabelLayoutEditor/controls.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/controls.test.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/TextProperties.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/TextProperties.test.tsx`

**Interfaces:**
- Consumes: `EditorAction`, `BlockPatch` (Task 4); `InsertTarget` (Task 6); `FONT_LABELS`, `OVERFLOW_LABELS` (Task 6); `templateError`, `LAYOUT_BOUNDS` (Task 1); `NumberInput` (`../NumberInput/NumberInput`), `inputClasses` (`../TemplateCustomizer/NumField`).
- Produces (controls.tsx): `editorButtonClass: string`, `TemplateInput({ label, value, onChange, insertRef }: { label: string; value: string; onChange: (value: string) => void; insertRef: RefObject<InsertTarget> })`, `NumberField({ label, value, onChange, min?, max?, step? })`, `SelectField<T extends string>({ label, value, options: readonly { value: T; label: string }[], onChange: (value: T) => void, disabled? })`, `CheckboxField({ label, checked, onChange })`, `ButtonGroup<T extends string>({ label, value, options, onChange })`, `IconButton({ label, onClick, disabled?, children })`.
- Produces (TextProperties.tsx): `TextProperties({ block, dispatch, insertRef }: { block: TextBlock; dispatch: Dispatch<EditorAction>; insertRef: RefObject<InsertTarget> })`.

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/components/LabelLayoutEditor/controls.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ButtonGroup, TemplateInput } from './controls'
import type { InsertTarget } from './FieldPalette'

function renderTemplate(value = '{code}') {
  const onChange = vi.fn()
  const insertRef = createRef<InsertTarget>() as { current: InsertTarget }
  insertRef.current = null
  const view = render(
    <TemplateInput label="Text" value={value} onChange={onChange} insertRef={insertRef} />
  )
  return { onChange, insertRef, view, input: screen.getByLabelText('Text') as HTMLInputElement }
}

describe('TemplateInput', () => {
  it('passes on valid templates', () => {
    const { onChange, input } = renderTemplate()
    fireEvent.change(input, { target: { value: '{code} - {name}' } })
    expect(onChange).toHaveBeenCalledWith('{code} - {name}')
  })

  it('keeps an invalid template in the input with its error', () => {
    const { onChange, input } = renderTemplate()
    fireEvent.change(input, { target: { value: '{foo}' } })
    expect(onChange).not.toHaveBeenCalled()
    expect(input).toHaveValue('{foo}')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Unknown field {foo}')).toBeInTheDocument()
  })

  it('follows a new value from outside (undo)', () => {
    const { view, input } = renderTemplate()
    fireEvent.change(input, { target: { value: '{foo}' } })
    const insertRef = { current: null }
    view.rerender(
      <TemplateInput label="Text" value="{name}" onChange={vi.fn()} insertRef={insertRef} />
    )
    expect(input).toHaveValue('{name}')
  })

  it('offers a caret insertion while focused', async () => {
    const { onChange, insertRef, input } = renderTemplate('A  B')
    await userEvent.click(input)
    input.setSelectionRange(2, 2)
    expect(insertRef.current).not.toBeNull()
    act(() => insertRef.current!('{code}'))
    expect(onChange).toHaveBeenCalledWith('A {code} B')
    fireEvent.blur(input)
    expect(insertRef.current).toBeNull()
  })
})

describe('ButtonGroup', () => {
  it('marks the current option and reports a new one', async () => {
    const onChange = vi.fn()
    render(
      <ButtonGroup
        label="Align"
        value="left"
        options={[
          { value: 'left', label: 'Left' },
          { value: 'right', label: 'Right' },
        ]}
        onChange={onChange}
      />
    )
    expect(screen.getByRole('button', { name: 'Left' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Right' }))
    expect(onChange).toHaveBeenCalledWith('right')
  })
})
```

Create `frontend/src/components/LabelLayoutEditor/TextProperties.test.tsx`:

```tsx
import { describe, expect, it } from 'vitest'
import { useReducer } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TextProperties } from './TextProperties'
import { editorReducer, initEditorState } from './editorState'
import { layoutOf, textBlock } from './testLayouts'
import type { TextBlock } from '../../types/labelLayout'

function Harness({ initial }: { initial: TextBlock }) {
  const [state, dispatch] = useReducer(editorReducer, layoutOf([initial]), initEditorState)
  const block = state.draft.blocks[0] as TextBlock
  return (
    <>
      <TextProperties block={block} dispatch={dispatch} insertRef={{ current: null }} />
      <output data-testid="block">{JSON.stringify(block)}</output>
    </>
  )
}

const current = () => JSON.parse(screen.getByTestId('block').textContent!) as TextBlock

describe('TextProperties', () => {
  it('edits the template', () => {
    render(<Harness initial={textBlock()} />)
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: '{code}!' } })
    expect(current().text).toBe('{code}!')
  })

  it('changes font, overflow and case', async () => {
    render(<Harness initial={textBlock()} />)
    await userEvent.selectOptions(screen.getByLabelText('Font'), 'CinzelBold')
    await userEvent.selectOptions(screen.getByLabelText('When too long'), 'wrap')
    await userEvent.click(screen.getByLabelText('UPPERCASE'))
    expect(current()).toMatchObject({ font: 'CinzelBold', overflow: 'wrap', uppercase: true })
  })

  it('shows line height only for wrap', async () => {
    render(<Harness initial={textBlock()} />)
    expect(screen.queryByLabelText('Line height')).not.toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('When too long'), 'wrap')
    expect(screen.getByLabelText('Line height')).toHaveValue(1.2)
  })

  it('lowers the minimum size with the size', () => {
    render(<Harness initial={textBlock({ size: 10, minSize: 8 })} />)
    fireEvent.change(screen.getByLabelText('Size (pt)'), { target: { value: '6' } })
    expect(current()).toMatchObject({ size: 6, minSize: 6 })
  })

  it('adds, reorders and removes fallbacks', async () => {
    render(<Harness initial={textBlock({ text: '{name}' })} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add fallback' }))
    fireEvent.change(screen.getByLabelText('Fallback 1'), { target: { value: '{short_name}' } })
    await userEvent.click(screen.getByRole('button', { name: 'Add fallback' }))
    fireEvent.change(screen.getByLabelText('Fallback 2'), { target: { value: '{code}' } })
    expect(current().fallbacks).toEqual(['{short_name}', '{code}'])
    await userEvent.click(screen.getByRole('button', { name: 'Move fallback 2 up' }))
    expect(current().fallbacks).toEqual(['{code}', '{short_name}'])
    await userEvent.click(screen.getByRole('button', { name: 'Remove fallback 1' }))
    expect(current().fallbacks).toEqual(['{short_name}'])
    expect(within(screen.getByRole('group', { name: /Shorter versions/ })).getByLabelText('Fallback 1')).toHaveValue('{short_name}')
  })

  it('allows at most five fallbacks', () => {
    render(<Harness initial={textBlock({ fallbacks: ['a', 'b', 'c', 'd', 'e'] })} />)
    expect(screen.getByRole('button', { name: 'Add fallback' })).toBeDisabled()
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutEditor/controls.test.tsx src/components/LabelLayoutEditor/TextProperties.test.tsx`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement controls.tsx**

Create `frontend/src/components/LabelLayoutEditor/controls.tsx`:

```tsx
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { templateError } from '../../utils/layoutValidation'
import { NumberInput } from '../NumberInput/NumberInput'
import { inputClasses } from '../TemplateCustomizer/NumField'
import type { InsertTarget } from './FieldPalette'

export const editorButtonClass =
  'h-8 px-2.5 border border-mtg-border rounded text-sm text-mtg-text hover:bg-mtg-hover-bg transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent'

const labelClass = 'text-xs text-mtg-text-muted'

interface TemplateInputProps {
  label: string
  value: string
  /** Called with each valid template typed or inserted. */
  onChange: (value: string) => void
  /** Set while this input has focus, so palette clicks insert at its caret. */
  insertRef: RefObject<InsertTarget>
}

/**
 * A template field: literal text with {field} tokens. What the user types stays in
 * the input; only valid templates reach the layout, and the error shows meanwhile.
 */
export function TemplateInput({ label, value, onChange, insertRef }: TemplateInputProps) {
  const id = useId()
  const errorId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(value)
  const [lastValue, setLastValue] = useState(value)
  // Follow changes made elsewhere (undo, another block's values) over the draft.
  if (value !== lastValue) {
    setLastValue(value)
    if (draft !== value) setDraft(value)
  }
  const error = templateError(draft)

  const update = (next: string) => {
    setDraft(next)
    if (templateError(next) === null && next !== value) onChange(next)
  }

  const insert = (token: string) => {
    const input = inputRef.current
    if (!input) return
    // Read from the input: this function was handed out at focus time.
    const text = input.value
    const start = input.selectionStart ?? text.length
    const end = input.selectionEnd ?? start
    update(text.slice(0, start) + token + text.slice(end))
    const caret = start + token.length
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(caret, caret)
    })
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={draft}
        spellCheck={false}
        aria-invalid={error !== null}
        aria-describedby={error ? errorId : undefined}
        onChange={e => update(e.target.value)}
        onFocus={() => {
          insertRef.current = insert
        }}
        onBlur={() => {
          insertRef.current = null
        }}
        className={`${inputClasses} font-mono`}
      />
      {error && (
        <p id={errorId} className="text-xs text-red-500">
          {error}
        </p>
      )}
    </div>
  )
}

interface NumberFieldProps {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
}

export function NumberField({ label, value, onChange, min, max, step = 0.5 }: NumberFieldProps) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <NumberInput
        id={id}
        value={value}
        min={min}
        max={max}
        step={step}
        onValueChange={onChange}
        className={inputClasses}
      />
    </div>
  )
}

interface SelectFieldProps<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  disabled?: boolean
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: SelectFieldProps<T>) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={e => onChange(e.target.value as T)}
        className={inputClasses}
      >
        {options.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

interface CheckboxFieldProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export function CheckboxField({ label, checked, onChange }: CheckboxFieldProps) {
  return (
    <label className="flex items-center gap-2 text-sm text-mtg-text">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="h-4 w-4 accent-mtg-accent"
      />
      {label}
    </label>
  )
}

interface ButtonGroupProps<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}

export function ButtonGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: ButtonGroupProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1">
      <span className={labelClass}>{label}</span>
      <div className="flex">
        {options.map((option, i) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={`h-8 flex-1 border border-mtg-border px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent ${
              i === 0 ? 'rounded-l' : '-ml-px'
            } ${i === options.length - 1 ? 'rounded-r' : ''} ${
              option.value === value
                ? 'bg-mtg-accent text-black'
                : 'text-mtg-text hover:bg-mtg-hover-bg'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

interface IconButtonProps {
  label: string
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}

/** A small square button named by `label` (its content is a symbol). */
export function IconButton({ label, onClick, disabled, children }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="h-9 w-8 shrink-0 rounded border border-mtg-border text-sm text-mtg-text hover:bg-mtg-hover-bg disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent"
    >
      {children}
    </button>
  )
}
```

If `bg-mtg-accent`/`accent-mtg-accent` aren't defined theme colours, check `src/index.css` for the accent colour's Tailwind name (the picker uses `ring-mtg-accent`) and use the same family; keep a readable contrast for the pressed state.

- [ ] **Step 4: Implement TextProperties.tsx**

Create `frontend/src/components/LabelLayoutEditor/TextProperties.tsx`:

```tsx
import type { Dispatch, RefObject } from 'react'
import { FONT_IDS, OVERFLOWS, type TextBlock } from '../../types/labelLayout'
import { LAYOUT_BOUNDS } from '../../utils/layoutValidation'
import { CheckboxField, IconButton, NumberField, SelectField, TemplateInput, editorButtonClass } from './controls'
import type { BlockPatch, EditorAction } from './editorState'
import { FONT_LABELS, OVERFLOW_LABELS } from './fieldCatalog'
import type { InsertTarget } from './FieldPalette'

interface TextPropertiesProps {
  block: TextBlock
  dispatch: Dispatch<EditorAction>
  insertRef: RefObject<InsertTarget>
}

const FONT_OPTIONS = FONT_IDS.map(id => ({ value: id, label: FONT_LABELS[id] }))
const OVERFLOW_OPTIONS = OVERFLOWS.map(id => ({ value: id, label: OVERFLOW_LABELS[id] }))

function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function TextProperties({ block, dispatch, insertRef }: TextPropertiesProps) {
  // Typing in one field is one undo step: changes with the same key merge.
  const patch = (changes: BlockPatch, key?: string) =>
    dispatch({
      type: 'patch',
      id: block.id,
      patch: changes,
      mergeKey: key ? `${key}:${block.id}` : undefined,
    })
  const setFallbacks = (fallbacks: string[], key?: string) => patch({ fallbacks }, key)
  const { size } = LAYOUT_BOUNDS

  return (
    <div className="flex flex-col gap-3">
      <TemplateInput
        label="Text"
        value={block.text}
        insertRef={insertRef}
        onChange={text => patch({ text }, 'text')}
      />
      <p className="text-xs text-mtg-text-muted">
        Click a field on the left to insert it. Dates take a format, like{' '}
        <code>{'{released:MMM yyyy}'}</code> (yyyy, yy, MMMM, MMM, MM, dd).
      </p>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs text-mtg-text-muted">
          Shorter versions (tried in order when the text doesn&apos;t fit)
        </legend>
        {block.fallbacks.map((fallback, i) => (
          <div key={i} className="flex items-end gap-1">
            <div className="min-w-0 flex-1">
              <TemplateInput
                label={`Fallback ${i + 1}`}
                value={fallback}
                insertRef={insertRef}
                onChange={value =>
                  setFallbacks(
                    block.fallbacks.map((f, j) => (j === i ? value : f)),
                    `fallback${i}`
                  )
                }
              />
            </div>
            <IconButton
              label={`Move fallback ${i + 1} up`}
              disabled={i === 0}
              onClick={() => setFallbacks(moved(block.fallbacks, i, i - 1))}
            >
              ↑
            </IconButton>
            <IconButton
              label={`Move fallback ${i + 1} down`}
              disabled={i === block.fallbacks.length - 1}
              onClick={() => setFallbacks(moved(block.fallbacks, i, i + 1))}
            >
              ↓
            </IconButton>
            <IconButton
              label={`Remove fallback ${i + 1}`}
              onClick={() => setFallbacks(block.fallbacks.filter((_, j) => j !== i))}
            >
              ×
            </IconButton>
          </div>
        ))}
        <button
          type="button"
          className={editorButtonClass}
          disabled={block.fallbacks.length >= LAYOUT_BOUNDS.fallbacks}
          onClick={() => setFallbacks([...block.fallbacks, block.text])}
        >
          Add fallback
        </button>
      </fieldset>

      <SelectField
        label="Font"
        value={block.font}
        options={FONT_OPTIONS}
        onChange={font => patch({ font })}
      />
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          label="Size (pt)"
          value={block.size}
          min={size.min}
          max={size.max}
          onChange={value =>
            patch(value < block.minSize ? { size: value, minSize: value } : { size: value }, 'size')
          }
        />
        <NumberField
          label="Min size (pt)"
          value={block.minSize}
          min={size.min}
          max={block.size}
          onChange={minSize => patch({ minSize }, 'minSize')}
        />
      </div>
      <SelectField
        label="When too long"
        value={block.overflow}
        options={OVERFLOW_OPTIONS}
        onChange={overflow => patch({ overflow })}
      />
      {block.overflow === 'wrap' && (
        <NumberField
          label="Line height"
          value={block.lineHeight}
          min={LAYOUT_BOUNDS.lineHeight.min}
          max={LAYOUT_BOUNDS.lineHeight.max}
          step={0.1}
          onChange={lineHeight => patch({ lineHeight }, 'lineHeight')}
        />
      )}
      <CheckboxField
        label="UPPERCASE"
        checked={block.uppercase}
        onChange={uppercase => patch({ uppercase })}
      />
      <CheckboxField
        label="Flow around blocks above"
        checked={block.avoid}
        onChange={avoid => patch({ avoid })}
      />
    </div>
  )
}
```

- [ ] **Step 5: Run the tests, lint and format**

Run: `bun run test -- src/components/LabelLayoutEditor && bun run lint && bunx prettier --check src`
Expected: PASS. (Prettier may re-wrap the long import line in `TextProperties.tsx`: run `bunx prettier --write` on the new files.)

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/LabelLayoutEditor/controls.tsx frontend/src/components/LabelLayoutEditor/controls.test.tsx frontend/src/components/LabelLayoutEditor/TextProperties.tsx frontend/src/components/LabelLayoutEditor/TextProperties.test.tsx
git commit -m "feat(frontend): text block properties in the layout editor"
```

---

### Task 9: Block, multi-selection and layout properties

The rest of the right column. For one block: its type section (Task 8's text section, or the icon source), align and vertical align, position and size in the template's unit, "Show only when" conditions, lock, bring forward / send backward, duplicate, delete. For several blocks: align, distribute, duplicate, delete. With nothing selected: the layout's gap.

**Files:**
- Create: `frontend/src/components/LabelLayoutEditor/BlockProperties.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/PropertiesPanel.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/PropertiesPanel.test.tsx`

**Interfaces:**
- Consumes: Task 8's controls and `TextProperties`; `clampFrame`, `frameOf` (Task 3); `FIELD_LABELS` (Task 6); `fromPoints`, `toPoints` from `../../utils/unitConversion`; `TemplateMeasurementUnit` from `../../types`.
- Produces: `PropertiesPanel(props: PropertiesPanelProps)` with

```ts
interface PropertiesPanelProps {
  layout: LabelLayout
  selection: string[]
  dispatch: Dispatch<EditorAction>
  unit: TemplateMeasurementUnit
  /** Label size in points. */
  labelWidth: number
  labelHeight: number
  insertRef: RefObject<InsertTarget>
}
```

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/components/LabelLayoutEditor/PropertiesPanel.test.tsx`:

```tsx
import { describe, expect, it } from 'vitest'
import { useReducer } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PropertiesPanel } from './PropertiesPanel'
import { editorReducer, initEditorState } from './editorState'
import { iconBlock, layoutOf, textBlock } from './testLayouts'
import type { LabelLayout } from '../../types/labelLayout'

const layout = layoutOf([
  textBlock({ id: 'a', x: 0.1, y: 0.1, w: 0.2, h: 0.2 }),
  textBlock({ id: 'b', x: 0.5, y: 0.4, w: 0.3, h: 0.4 }),
  iconBlock({ id: 'c', x: 0.7, y: 0.1, w: 0.2, h: 0.2 }),
])

function Harness({ selection }: { selection: string[] }) {
  const [state, dispatch] = useReducer(editorReducer, layout, l =>
    editorReducer(initEditorState(l), { type: 'select', ids: selection })
  )
  return (
    <>
      <PropertiesPanel
        layout={state.draft}
        selection={state.selection}
        dispatch={dispatch}
        unit="in"
        labelWidth={189}
        labelHeight={72}
        insertRef={{ current: null }}
      />
      <output data-testid="state">{JSON.stringify(state.draft)}</output>
      <output data-testid="selection">{state.selection.join(',')}</output>
    </>
  )
}

const draft = () => JSON.parse(screen.getByTestId('state').textContent!) as LabelLayout
const find = (id: string) => draft().blocks.find(b => b.id === id)!

describe('PropertiesPanel', () => {
  it('edits the layout gap when nothing is selected', () => {
    render(<Harness selection={[]} />)
    fireEvent.change(screen.getByLabelText('Gap around blocks (pt)'), { target: { value: '3' } })
    expect(draft().gap).toBe(3)
  })

  it('aligns a block inside its box', async () => {
    render(<Harness selection={['a']} />)
    await userEvent.click(screen.getByRole('button', { name: 'Center' }))
    await userEvent.click(screen.getByRole('button', { name: 'Bottom' }))
    expect(find('a')).toMatchObject({ align: 'center', valign: 'bottom' })
  })

  it('shows and edits the position in the template unit', () => {
    render(<Harness selection={['a']} />)
    // 0.1 × 189 pt = 18.9 pt = 0.2625 in
    expect(screen.getByLabelText('X (in)')).toHaveValue(0.263)
    fireEvent.change(screen.getByLabelText('X (in)'), { target: { value: '0.5' } })
    expect(find('a').x).toBeCloseTo(36 / 189, 4)
  })

  it('edits show-when conditions', async () => {
    render(<Harness selection={['a']} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add condition' }))
    await userEvent.selectOptions(screen.getByLabelText('Condition 1 field'), 'letter')
    await userEvent.selectOptions(screen.getByLabelText('Condition 1 test'), 'false')
    expect(find('a').showWhen).toEqual([{ field: 'letter', present: false }])
    await userEvent.click(screen.getByRole('button', { name: 'Remove condition 1' }))
    expect(find('a').showWhen).toEqual([])
  })

  it('locks, reorders, duplicates and deletes a block', async () => {
    render(<Harness selection={['a']} />)
    await userEvent.click(screen.getByLabelText('Lock position'))
    expect(find('a').locked).toBe(true)
    expect(screen.getByRole('button', { name: 'Send backward' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Bring forward' }))
    expect(draft().blocks.map(b => b.id)).toEqual(['b', 'a', 'c'])
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    expect(draft().blocks).toHaveLength(4)
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(draft().blocks).toHaveLength(3)
  })

  it('changes an icon block source', async () => {
    render(<Harness selection={['c']} />)
    await userEvent.selectOptions(screen.getByLabelText('Icon'), 'mana_symbol')
    expect(find('c')).toMatchObject({ type: 'icon', source: 'mana_symbol' })
  })

  it('aligns and distributes several blocks', async () => {
    render(<Harness selection={['a', 'b']} />)
    expect(screen.getByText('2 blocks selected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Distribute horizontally' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Align left edges' }))
    expect(find('b').x).toBe(0.1)
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutEditor/PropertiesPanel.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement BlockProperties.tsx**

Create `frontend/src/components/LabelLayoutEditor/BlockProperties.tsx`:

```tsx
import type { Dispatch, RefObject } from 'react'
import type { TemplateMeasurementUnit } from '../../types'
import {
  ALIGNS,
  ICON_FIELD_IDS,
  TEXT_FIELD_IDS,
  VALIGNS,
  type Block,
  type Condition,
  type FieldId,
  type IconFieldId,
} from '../../types/labelLayout'
import { fromPoints, toPoints } from '../../utils/unitConversion'
import { LAYOUT_BOUNDS } from '../../utils/layoutValidation'
import {
  ButtonGroup,
  CheckboxField,
  IconButton,
  NumberField,
  SelectField,
  editorButtonClass,
} from './controls'
import type { BlockPatch, EditorAction } from './editorState'
import { FIELD_LABELS } from './fieldCatalog'
import type { InsertTarget } from './FieldPalette'
import { clampFrame, frameOf, type Frame } from './geometry'
import { TextProperties } from './TextProperties'

const ALIGN_LABELS = { left: 'Left', center: 'Center', right: 'Right' } as const
const VALIGN_LABELS = { top: 'Top', middle: 'Middle', bottom: 'Bottom' } as const
const ALIGN_OPTIONS = ALIGNS.map(value => ({ value, label: ALIGN_LABELS[value] }))
const VALIGN_OPTIONS = VALIGNS.map(value => ({ value, label: VALIGN_LABELS[value] }))
const ICON_OPTIONS = ICON_FIELD_IDS.map(value => ({ value, label: FIELD_LABELS[value] }))
const FIELD_OPTIONS = [...TEXT_FIELD_IDS, ...ICON_FIELD_IDS].map(value => ({
  value,
  label: FIELD_LABELS[value],
}))
const PRESENT_OPTIONS = [
  { value: 'true', label: 'has a value' },
  { value: 'false', label: 'is empty' },
] as const

interface BlockPropertiesProps {
  block: Block
  index: number
  count: number
  dispatch: Dispatch<EditorAction>
  unit: TemplateMeasurementUnit
  labelWidth: number
  labelHeight: number
  insertRef: RefObject<InsertTarget>
}

export function BlockProperties({
  block,
  index,
  count,
  dispatch,
  unit,
  labelWidth,
  labelHeight,
  insertRef,
}: BlockPropertiesProps) {
  const patch = (changes: BlockPatch, key?: string) =>
    dispatch({
      type: 'patch',
      id: block.id,
      patch: changes,
      mergeKey: key ? `${key}:${block.id}` : undefined,
    })

  // Position and size in the template's unit; a frame that no longer fits is moved in.
  const places = unit === 'in' ? 1000 : 100
  const side = (key: keyof Frame) => (key === 'x' || key === 'w' ? labelWidth : labelHeight)
  const shown = (key: keyof Frame) =>
    Math.round(fromPoints(block[key] * side(key), unit) * places) / places
  const setFrame = (key: keyof Frame, value: number) =>
    patch(clampFrame({ ...frameOf(block), [key]: toPoints(value, unit) / side(key) }), key)

  const setConditions = (showWhen: Condition[]) => patch({ showWhen })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-mtg-text">
          {block.type === 'text' ? 'Text block' : 'Icon block'}
        </h3>
        <div className="flex gap-1">
          <button type="button" className={editorButtonClass} onClick={() => dispatch({ type: 'duplicate' })}>
            Duplicate
          </button>
          <button type="button" className={editorButtonClass} onClick={() => dispatch({ type: 'remove' })}>
            Delete
          </button>
        </div>
      </div>

      {block.type === 'text' ? (
        <TextProperties block={block} dispatch={dispatch} insertRef={insertRef} />
      ) : (
        <SelectField<IconFieldId>
          label="Icon"
          value={block.source}
          options={ICON_OPTIONS}
          onChange={source => patch({ source })}
        />
      )}

      <ButtonGroup
        label="Align"
        value={block.align}
        options={ALIGN_OPTIONS}
        onChange={align => patch({ align })}
      />
      <ButtonGroup
        label="Vertical align"
        value={block.valign}
        options={VALIGN_OPTIONS}
        onChange={valign => patch({ valign })}
      />

      <div className="grid grid-cols-2 gap-2">
        {(['x', 'y', 'w', 'h'] as const).map(key => (
          <NumberField
            key={key}
            label={`${key.toUpperCase()} (${unit})`}
            value={shown(key)}
            min={0}
            step={unit === 'in' ? 0.01 : 0.5}
            onChange={value => setFrame(key, value)}
          />
        ))}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs text-mtg-text-muted">
          Show only when (all must hold)
        </legend>
        {block.showWhen.map((condition, i) => (
          <div key={i} className="flex items-end gap-1">
            <div className="min-w-0 flex-1">
              <SelectField<FieldId>
                label={`Condition ${i + 1} field`}
                value={condition.field}
                options={FIELD_OPTIONS}
                onChange={field =>
                  setConditions(block.showWhen.map((c, j) => (j === i ? { ...c, field } : c)))
                }
              />
            </div>
            <div className="w-28">
              <SelectField
                label={`Condition ${i + 1} test`}
                value={condition.present ? 'true' : 'false'}
                options={PRESENT_OPTIONS}
                onChange={value =>
                  setConditions(
                    block.showWhen.map((c, j) => (j === i ? { ...c, present: value === 'true' } : c))
                  )
                }
              />
            </div>
            <IconButton
              label={`Remove condition ${i + 1}`}
              onClick={() => setConditions(block.showWhen.filter((_, j) => j !== i))}
            >
              ×
            </IconButton>
          </div>
        ))}
        <button
          type="button"
          className={editorButtonClass}
          disabled={block.showWhen.length >= LAYOUT_BOUNDS.conditions}
          onClick={() => setConditions([...block.showWhen, { field: 'rarity', present: true }])}
        >
          Add condition
        </button>
      </fieldset>

      <CheckboxField
        label="Lock position"
        checked={block.locked}
        onChange={locked => patch({ locked })}
      />
      <div className="flex gap-1">
        <button
          type="button"
          className={editorButtonClass}
          disabled={index === count - 1}
          onClick={() => dispatch({ type: 'reorder', direction: 'forward' })}
        >
          Bring forward
        </button>
        <button
          type="button"
          className={editorButtonClass}
          disabled={index === 0}
          onClick={() => dispatch({ type: 'reorder', direction: 'backward' })}
        >
          Send backward
        </button>
      </div>
    </div>
  )
}
```

(The condition labels "Condition 1 field"/"Condition 1 test" are what screen readers announce; they are long for sighted users, so if that reads badly in the browser check, keep them as `aria-label`s and show short visible labels — but keep the accessible names the tests use.)

- [ ] **Step 4: Implement PropertiesPanel.tsx**

Create `frontend/src/components/LabelLayoutEditor/PropertiesPanel.tsx`:

```tsx
import type { Dispatch, RefObject } from 'react'
import type { TemplateMeasurementUnit } from '../../types'
import type { LabelLayout } from '../../types/labelLayout'
import { LAYOUT_BOUNDS } from '../../utils/layoutValidation'
import { BlockProperties } from './BlockProperties'
import { NumberField, editorButtonClass } from './controls'
import type { EditorAction } from './editorState'
import type { InsertTarget } from './FieldPalette'
import type { AlignEdge } from './geometry'

interface PropertiesPanelProps {
  layout: LabelLayout
  selection: string[]
  dispatch: Dispatch<EditorAction>
  unit: TemplateMeasurementUnit
  /** Label size in points. */
  labelWidth: number
  labelHeight: number
  insertRef: RefObject<InsertTarget>
}

const EDGES: readonly { edge: AlignEdge; label: string }[] = [
  { edge: 'left', label: 'Align left edges' },
  { edge: 'center', label: 'Align centers' },
  { edge: 'right', label: 'Align right edges' },
  { edge: 'top', label: 'Align top edges' },
  { edge: 'middle', label: 'Align middles' },
  { edge: 'bottom', label: 'Align bottom edges' },
]

/** The right column: the selected block's properties, the selection's, or the layout's. */
export function PropertiesPanel({
  layout,
  selection,
  dispatch,
  unit,
  labelWidth,
  labelHeight,
  insertRef,
}: PropertiesPanelProps) {
  if (selection.length === 1) {
    const index = layout.blocks.findIndex(b => b.id === selection[0])
    if (index < 0) return null
    return (
      <BlockProperties
        // A new block gets fresh inputs (their drafts belong to one block).
        key={layout.blocks[index].id}
        block={layout.blocks[index]}
        index={index}
        count={layout.blocks.length}
        dispatch={dispatch}
        unit={unit}
        labelWidth={labelWidth}
        labelHeight={labelHeight}
        insertRef={insertRef}
      />
    )
  }

  if (selection.length > 1) {
    return (
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium text-mtg-text">{selection.length} blocks selected</h3>
        <div className="grid grid-cols-2 gap-1">
          {EDGES.map(({ edge, label }) => (
            <button
              key={edge}
              type="button"
              className={editorButtonClass}
              onClick={() => dispatch({ type: 'align', edge })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            className={editorButtonClass}
            disabled={selection.length < 3}
            onClick={() => dispatch({ type: 'distribute', axis: 'x' })}
          >
            Distribute horizontally
          </button>
          <button
            type="button"
            className={editorButtonClass}
            disabled={selection.length < 3}
            onClick={() => dispatch({ type: 'distribute', axis: 'y' })}
          >
            Distribute vertically
          </button>
        </div>
        <div className="flex gap-1">
          <button type="button" className={editorButtonClass} onClick={() => dispatch({ type: 'duplicate' })}>
            Duplicate
          </button>
          <button type="button" className={editorButtonClass} onClick={() => dispatch({ type: 'remove' })}>
            Delete
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-mtg-text-muted">
        Select a block to edit it, or drag a field from the left onto the label.
      </p>
      <NumberField
        label="Gap around blocks (pt)"
        value={layout.gap}
        min={LAYOUT_BOUNDS.gap.min}
        max={LAYOUT_BOUNDS.gap.max}
        onChange={gap => dispatch({ type: 'layout', patch: { gap }, mergeKey: 'gap' })}
      />
      <p className="text-xs text-mtg-text-muted">
        Text that flows around a block above it keeps this far from it.
      </p>
    </div>
  )
}
```

- [ ] **Step 5: Run the tests, lint and format**

Run: `bun run test -- src/components/LabelLayoutEditor && bun run lint && bunx prettier --write src/components/LabelLayoutEditor && bun run format:check`
Expected: PASS.

The position test expects `0.263` for 0.2625 in: `Math.round(262.5) / 1000` = 0.263 (round half up). If `fromPoints` returns 0.26249999…, the displayed value is 0.262: then assert on what the code returns after confirming that `fromPoints(18.9, 'in')` really is below 0.2625 (print it), and say so in the report.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/LabelLayoutEditor/BlockProperties.tsx frontend/src/components/LabelLayoutEditor/PropertiesPanel.tsx frontend/src/components/LabelLayoutEditor/PropertiesPanel.test.tsx
git commit -m "feat(frontend): block and selection properties in the layout editor"
```

---

### Task 10: Keyboard shortcuts

**Files:**
- Create: `frontend/src/components/LabelLayoutEditor/useEditorShortcuts.ts`
- Create: `frontend/src/components/LabelLayoutEditor/useEditorShortcuts.test.tsx`

**Interfaces:**
- Consumes: `EditorAction` (Task 4).
- Produces: `NUDGE = 0.01`, `NUDGE_LARGE = 0.05`, `shortcutAction(e: ShortcutKey): EditorAction | null` where `ShortcutKey = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>`, `useEditorShortcuts(root: RefObject<HTMLElement | null>, dispatch: Dispatch<EditorAction>, enabled: boolean): void`. Escape is not handled here: the dialog's close handler deselects first (Task 13).

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/components/LabelLayoutEditor/useEditorShortcuts.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { useRef } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { NUDGE, NUDGE_LARGE, shortcutAction, useEditorShortcuts } from './useEditorShortcuts'

const key = (k: string, mods: Partial<Record<'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {}) => ({
  key: k,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
})

describe('shortcutAction', () => {
  it('nudges with the arrows', () => {
    expect(shortcutAction(key('ArrowLeft'))).toEqual({ type: 'nudge', dx: -NUDGE, dy: 0 })
    expect(shortcutAction(key('ArrowDown', { shiftKey: true }))).toEqual({
      type: 'nudge',
      dx: 0,
      dy: NUDGE_LARGE,
    })
  })

  it('maps the editing shortcuts', () => {
    expect(shortcutAction(key('Delete'))).toEqual({ type: 'remove' })
    expect(shortcutAction(key('Backspace'))).toEqual({ type: 'remove' })
    expect(shortcutAction(key('d', { metaKey: true }))).toEqual({ type: 'duplicate' })
    expect(shortcutAction(key('z', { ctrlKey: true }))).toEqual({ type: 'undo' })
    expect(shortcutAction(key('Z', { metaKey: true, shiftKey: true }))).toEqual({ type: 'redo' })
    expect(shortcutAction(key('y', { ctrlKey: true }))).toEqual({ type: 'redo' })
  })

  it('leaves other keys alone', () => {
    expect(shortcutAction(key('a'))).toBeNull()
    expect(shortcutAction(key('ArrowLeft', { altKey: true }))).toBeNull()
    expect(shortcutAction(key('ArrowLeft', { ctrlKey: true }))).toBeNull()
    expect(shortcutAction(key('Escape'))).toBeNull()
  })
})

function Harness({ dispatch }: { dispatch: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  useEditorShortcuts(root, dispatch, true)
  return (
    <div ref={root}>
      <button type="button">Block</button>
      <input aria-label="Name" />
    </div>
  )
}

describe('useEditorShortcuts', () => {
  it('acts on keys pressed inside the editor', () => {
    const dispatch = vi.fn()
    render(<Harness dispatch={dispatch} />)
    fireEvent.keyDown(screen.getByRole('button'), { key: 'Delete' })
    expect(dispatch).toHaveBeenCalledWith({ type: 'remove' })
  })

  it('ignores keys typed in an input', () => {
    const dispatch = vi.fn()
    render(<Harness dispatch={dispatch} />)
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Backspace' })
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'z', ctrlKey: true })
    expect(dispatch).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutEditor/useEditorShortcuts.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement useEditorShortcuts.ts**

Create `frontend/src/components/LabelLayoutEditor/useEditorShortcuts.ts`:

```ts
import { useEffect, type Dispatch, type RefObject } from 'react'
import type { EditorAction } from './editorState'

/** Arrow-key steps, as fractions of the label: 1 %, and 5 % with Shift. */
export const NUDGE = 0.01
export const NUDGE_LARGE = 0.05

type ShortcutKey = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  )
}

/** The editor action a key press stands for, or null. */
export function shortcutAction(e: ShortcutKey): EditorAction | null {
  const mod = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()
  if (mod && key === 'z') return { type: e.shiftKey ? 'redo' : 'undo' }
  if (mod && key === 'y') return { type: 'redo' }
  if (mod && key === 'd') return { type: 'duplicate' }
  if (mod || e.altKey) return null
  const step = e.shiftKey ? NUDGE_LARGE : NUDGE
  switch (e.key) {
    case 'ArrowLeft':
      return { type: 'nudge', dx: -step, dy: 0 }
    case 'ArrowRight':
      return { type: 'nudge', dx: step, dy: 0 }
    case 'ArrowUp':
      return { type: 'nudge', dx: 0, dy: -step }
    case 'ArrowDown':
      return { type: 'nudge', dx: 0, dy: step }
    case 'Delete':
    case 'Backspace':
      return { type: 'remove' }
    default:
      return null
  }
}

/** The editor's keyboard shortcuts, for keys pressed inside `root` and not in a form field. */
export function useEditorShortcuts(
  root: RefObject<HTMLElement | null>,
  dispatch: Dispatch<EditorAction>,
  enabled: boolean
) {
  useEffect(() => {
    const element = root.current
    if (!element || !enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const action = shortcutAction(e)
      if (!action) return
      // Ctrl/Cmd+D would bookmark the page; arrows would scroll it.
      e.preventDefault()
      dispatch(action)
    }
    element.addEventListener('keydown', onKeyDown)
    return () => element.removeEventListener('keydown', onKeyDown)
  }, [root, dispatch, enabled])
}
```

- [ ] **Step 4: Run the tests and lint**

Run: `bun run test -- src/components/LabelLayoutEditor && bun run lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/LabelLayoutEditor/useEditorShortcuts.ts frontend/src/components/LabelLayoutEditor/useEditorShortcuts.test.tsx
git commit -m "feat(frontend): keyboard shortcuts for the layout editor"
```

---

### Task 11: Real PDF preview

"Preview real PDF" asks the backend for the sample label with the draft layout and shows the PDF in the editor, so the differences between the browser's drawing and ReportLab's (kerning) are visible before printing. The production Content-Security-Policy blocks frames from `blob:` URLs (it falls back to `default-src 'self'`); a Chrome test while writing this plan showed that adding `frame-src 'self' blob:` is enough and `object-src 'none'` can stay.

**Files:**
- Create: `frontend/src/components/LabelLayoutEditor/PdfPreviewPanel.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/PdfPreviewPanel.test.tsx`
- Modify: `frontend/vercel.json`
- Modify: `frontend/src/__tests__/csp.test.ts`

**Interfaces:**
- Consumes: `generatePDF`, `GeneratePDFOptions` (`api/client.ts`, exported in Task 5); `editorButtonClass` (Task 8); `ErrorDisplay` (`../ErrorDisplay`).
- Produces: `PdfPreviewPanel({ request, onClose }: { request: GeneratePDFOptions; onClose: () => void })`. It fetches once per `request` object, so the caller must pass a request built once (a snapshot taken on click), not one rebuilt every render.

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/components/LabelLayoutEditor/PdfPreviewPanel.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PdfPreviewPanel } from './PdfPreviewPanel'
import type { GeneratePDFOptions } from '../../api/client'

const generatePDF = vi.fn()
vi.mock('../../api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  generatePDF: (options: GeneratePDFOptions) => generatePDF(options),
}))

const request: GeneratePDFOptions = {
  viewMode: 'sets',
  setIds: ['s'],
  template: 'avery5160',
  placeholders: 0,
}

const originalCreate = URL.createObjectURL
const originalRevoke = URL.revokeObjectURL
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:pdf')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  URL.createObjectURL = originalCreate
  URL.revokeObjectURL = originalRevoke
  generatePDF.mockReset()
})

describe('PdfPreviewPanel', () => {
  it('shows the PDF the backend returns', async () => {
    generatePDF.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }))
    const view = render(<PdfPreviewPanel request={request} onClose={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('Generating PDF')
    expect(await screen.findByTitle('PDF preview')).toHaveAttribute('src', 'blob:pdf')
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute('href', 'blob:pdf')
    expect(generatePDF).toHaveBeenCalledWith(request)
    view.unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:pdf')
  })

  it('shows the error when the backend refuses', async () => {
    generatePDF.mockRejectedValue(new Error('Block 1: unknown field'))
    render(<PdfPreviewPanel request={request} onClose={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Block 1: unknown field')
  })

  it('goes back to the editor', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    const onClose = vi.fn()
    render(<PdfPreviewPanel request={request} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Back to editor' }))
    expect(onClose).toHaveBeenCalled()
  })
})
```

Add to `frontend/src/__tests__/csp.test.ts`, inside `describe('Content-Security-Policy sources', …)`:

```ts
  it('lets the layout editor show its PDF preview in a frame', () => {
    // The preview is a blob: URL in an <iframe>; plugins stay blocked (object-src 'none').
    expect(cspDirectives().get('frame-src')).toEqual(["'self'", 'blob:'])
  })
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutEditor/PdfPreviewPanel.test.tsx src/__tests__/csp.test.ts`
Expected: FAIL (module not found; no `frame-src`).

- [ ] **Step 3: Implement PdfPreviewPanel.tsx**

Create `frontend/src/components/LabelLayoutEditor/PdfPreviewPanel.tsx`:

```tsx
import { useEffect, useState } from 'react'
import { generatePDF, type GeneratePDFOptions } from '../../api/client'
import { ErrorDisplay } from '../ErrorDisplay'
import { editorButtonClass } from './controls'

type Preview =
  | { status: 'loading' }
  | { status: 'ready'; url: string }
  | { status: 'error'; message: string }

interface PdfPreviewPanelProps {
  /** Built once per preview: a new object fetches again. */
  request: GeneratePDFOptions
  onClose: () => void
}

/** The sample label as the backend prints it, with the draft layout. */
export function PdfPreviewPanel({ request, onClose }: PdfPreviewPanelProps) {
  const [preview, setPreview] = useState<Preview>({ status: 'loading' })

  useEffect(() => {
    let live = true
    let url: string | null = null
    void generatePDF(request).then(
      blob => {
        if (!live) return
        url = URL.createObjectURL(blob)
        setPreview({ status: 'ready', url })
      },
      (error: unknown) => {
        if (live) {
          setPreview({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          })
        }
      }
    )
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [request])

  return (
    <section aria-label="PDF preview" className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm text-mtg-text">
          The sample label as the PDF prints it (first position on the sheet)
        </h3>
        <div className="flex gap-2">
          {preview.status === 'ready' && (
            <a
              href={preview.url}
              download="label-preview.pdf"
              className={`${editorButtonClass} inline-flex items-center`}
            >
              Download
            </a>
          )}
          <button type="button" onClick={onClose} className={editorButtonClass}>
            Back to editor
          </button>
        </div>
      </div>
      {preview.status === 'loading' && (
        <p role="status" className="text-sm text-mtg-text-muted">
          Generating PDF…
        </p>
      )}
      {preview.status === 'error' && <ErrorDisplay message={preview.message} />}
      {preview.status === 'ready' && (
        <iframe
          title="PDF preview"
          src={preview.url}
          className="min-h-[360px] w-full flex-1 rounded border border-mtg-border bg-white"
        />
      )}
    </section>
  )
}
```

- [ ] **Step 4: Allow blob: frames in the CSP**

In `frontend/vercel.json`, in the `Content-Security-Policy` value, insert `frame-src 'self' blob:; ` immediately before `frame-ancestors 'none'`, so that part reads `… form-action 'self' https://www.paypal.com; frame-src 'self' blob:; frame-ancestors 'none'; …`. Change nothing else in the value.

- [ ] **Step 5: Run the tests and lint**

Run: `bun run test -- src/components/LabelLayoutEditor src/__tests__/csp.test.ts && bun run lint`
Expected: PASS (the existing `object-src 'none'` test still passes).

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/LabelLayoutEditor/PdfPreviewPanel.tsx frontend/src/components/LabelLayoutEditor/PdfPreviewPanel.test.tsx frontend/vercel.json frontend/src/__tests__/csp.test.ts
git commit -m "feat(frontend): real PDF preview for the layout editor"
```

---

### Task 12: Sample bar and toolbar

Two presentational pieces of the dialog. The sample bar picks the sample set and label kind, shows hidden blocks, and sets the zoom. The toolbar holds the layout picker, the name (renaming is editing it and saving), undo/redo, save, save as (inline name form), delete (inline confirmation), reset, import, export, preview and close.

**Files:**
- Create: `frontend/src/components/LabelLayoutEditor/SampleBar.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/EditorToolbar.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/EditorToolbar.test.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/useFontsFailed.ts`

**Interfaces:**
- Consumes: `SAMPLE_KINDS`, `SampleKind` (Task 5); `Zoom`, `ZOOMS` (Task 7); controls (Task 8); `layoutNameError` (Task 1); `CLASSIC_ID`.
- Produces:

```ts
interface SampleBarProps {
  samples: LayoutSample[]
  sampleIndex: number
  onSampleChange: (index: number) => void
  kind: SampleKind
  onKindChange: (kind: SampleKind) => void
  showHidden: boolean
  onShowHiddenChange: (show: boolean) => void
  zoom: Zoom
  onZoomChange: (zoom: Zoom) => void
}
export function SampleBar(props: SampleBarProps): JSX.Element

interface EditorToolbarProps {
  titleId: string
  closeRef: RefObject<HTMLButtonElement | null>
  layouts: LabelLayout[]
  /** CLASSIC_ID while editing a draft of Classic, else the saved layout's id. */
  sourceId: string
  onPick: (id: string) => void
  name: string
  onNameChange: (name: string) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  dirty: boolean
  /** Why the draft can't be saved, or null. */
  saveBlocker: string | null
  onSave: () => void
  onSaveAs: (name: string) => void
  onDelete: () => void
  onReset: () => void
  onExport: () => void
  onImport: (file: File) => void
  /** Why the PDF can't be previewed, or null. */
  previewBlocker: string | null
  onPreview: () => void
  onClose: () => void
}
export function EditorToolbar(props: EditorToolbarProps): JSX.Element

export function useFontsFailed(): boolean
```

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/components/LabelLayoutEditor/EditorToolbar.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { createRef, type ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EditorToolbar } from './EditorToolbar'
import { layoutOf, textBlock } from './testLayouts'

const saved = layoutOf([textBlock()], { id: 'mine', name: 'Mine' })

function setup(overrides: Partial<ComponentProps<typeof EditorToolbar>> = {}) {
  const props: ComponentProps<typeof EditorToolbar> = {
    titleId: 't',
    closeRef: createRef(),
    layouts: [saved],
    sourceId: 'mine',
    onPick: vi.fn(),
    name: 'Mine',
    onNameChange: vi.fn(),
    canUndo: true,
    canRedo: false,
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    dirty: true,
    saveBlocker: null,
    onSave: vi.fn(),
    onSaveAs: vi.fn(),
    onDelete: vi.fn(),
    onReset: vi.fn(),
    onExport: vi.fn(),
    onImport: vi.fn(),
    previewBlocker: null,
    onPreview: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  }
  render(<EditorToolbar {...props} />)
  return props
}

describe('EditorToolbar', () => {
  it('saves a saved layout in place', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(props.onSave).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled()
  })

  it('only saves Classic under a new name', async () => {
    const props = setup({ sourceId: 'classic', name: 'Classic' })
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    expect(screen.getByText(/Classic is built in/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    const input = screen.getByLabelText('New layout name')
    await userEvent.clear(input)
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    expect(props.onSaveAs).not.toHaveBeenCalled()
    expect(screen.getByText('Use 1 to 80 characters')).toBeInTheDocument()
    await userEvent.type(input, 'Tall labels')
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    expect(props.onSaveAs).toHaveBeenCalledWith('Tall labels')
  })

  it('explains why the draft cannot be saved', () => {
    setup({ saveBlocker: 'Add a block first' })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('title', 'Add a block first')
  })

  it('confirms before deleting', async () => {
    const props = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Delete layout' }))
    expect(props.onDelete).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Delete Mine' }))
    expect(props.onDelete).toHaveBeenCalled()
  })

  it('cannot delete or reset a clean Classic draft', () => {
    setup({ sourceId: 'classic', dirty: false })
    expect(screen.queryByRole('button', { name: 'Delete layout' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled()
  })

  it('picks a layout, renames and imports', async () => {
    const props = setup()
    await userEvent.selectOptions(screen.getByLabelText('Layout'), 'classic')
    expect(props.onPick).toHaveBeenCalledWith('classic')
    await userEvent.type(screen.getByLabelText('Layout name'), '!')
    expect(props.onNameChange).toHaveBeenLastCalledWith('Mine!')
    const file = new File(['{}'], 'l.json', { type: 'application/json' })
    await userEvent.upload(screen.getByLabelText('Import layout file'), file)
    expect(props.onImport).toHaveBeenCalledWith(file)
  })

  it('previews only when it can', () => {
    setup({ previewBlocker: 'Pick a set to preview the PDF' })
    const button = screen.getByRole('button', { name: 'Preview PDF' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('title', 'Pick a set to preview the PDF')
  })
})
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutEditor/EditorToolbar.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement SampleBar.tsx**

Create `frontend/src/components/LabelLayoutEditor/SampleBar.tsx`:

```tsx
import type { LayoutSample } from '../../types/labelLayout'
import { inputClasses } from '../TemplateCustomizer/NumField'
import { CheckboxField } from './controls'
import { ZOOMS, type Zoom } from './EditorCanvas'
import { SAMPLE_KINDS, type SampleKind } from './samples'

interface SampleBarProps {
  samples: LayoutSample[]
  sampleIndex: number
  onSampleChange: (index: number) => void
  kind: SampleKind
  onKindChange: (kind: SampleKind) => void
  showHidden: boolean
  onShowHiddenChange: (show: boolean) => void
  zoom: Zoom
  onZoomChange: (zoom: Zoom) => void
}

/** What the canvas shows: which set, as which kind of label, and how big. */
export function SampleBar({
  samples,
  sampleIndex,
  onSampleChange,
  kind,
  onKindChange,
  showHidden,
  onShowHiddenChange,
  zoom,
  onZoomChange,
}: SampleBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <select
        aria-label="Sample set"
        value={sampleIndex}
        disabled={kind === 'types'}
        onChange={e => onSampleChange(Number(e.target.value))}
        className={`${inputClasses} w-auto max-w-[260px]`}
      >
        {samples.map((sample, i) => (
          <option key={sample.id ?? `sample-${i}`} value={i}>
            {sample.item.name ?? 'Sample'}
          </option>
        ))}
      </select>
      <div role="radiogroup" aria-label="Label kind" className="flex flex-wrap">
        {SAMPLE_KINDS.map((option, i) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={kind === option.id}
            onClick={() => onKindChange(option.id)}
            className={`h-8 border border-mtg-border px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent ${
              i === 0 ? 'rounded-l' : '-ml-px'
            } ${i === SAMPLE_KINDS.length - 1 ? 'rounded-r' : ''} ${
              kind === option.id ? 'bg-mtg-accent text-black' : 'text-mtg-text hover:bg-mtg-hover-bg'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <CheckboxField label="Show hidden blocks" checked={showHidden} onChange={onShowHiddenChange} />
      <select
        aria-label="Zoom"
        value={String(zoom)}
        onChange={e => onZoomChange(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
        className={`${inputClasses} w-auto`}
      >
        {ZOOMS.map(z => (
          <option key={String(z)} value={String(z)}>
            {z === 'fit' ? 'Fit' : `${z * 100}%`}
          </option>
        ))}
      </select>
    </div>
  )
}
```

(Use the same pressed-state colour classes as `ButtonGroup` in `controls.tsx`, whatever Task 8 settled on.)

- [ ] **Step 4: Implement EditorToolbar.tsx**

Create `frontend/src/components/LabelLayoutEditor/EditorToolbar.tsx`:

```tsx
import { useId, useState, type RefObject } from 'react'
import { CLASSIC_ID, type LabelLayout } from '../../types/labelLayout'
import { layoutNameError } from '../../utils/layoutValidation'
import { inputClasses } from '../TemplateCustomizer/NumField'
import { CloseIconButton } from '../Modal/ModalFrame'
import { editorButtonClass } from './controls'

interface EditorToolbarProps {
  titleId: string
  closeRef: RefObject<HTMLButtonElement | null>
  layouts: LabelLayout[]
  sourceId: string
  onPick: (id: string) => void
  name: string
  onNameChange: (name: string) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  dirty: boolean
  saveBlocker: string | null
  onSave: () => void
  onSaveAs: (name: string) => void
  onDelete: () => void
  onReset: () => void
  onExport: () => void
  onImport: (file: File) => void
  previewBlocker: string | null
  onPreview: () => void
  onClose: () => void
}

export function EditorToolbar({
  titleId,
  closeRef,
  layouts,
  sourceId,
  onPick,
  name,
  onNameChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  dirty,
  saveBlocker,
  onSave,
  onSaveAs,
  onDelete,
  onReset,
  onExport,
  onImport,
  previewBlocker,
  onPreview,
  onClose,
}: EditorToolbarProps) {
  const nameId = useId()
  const nameErrorId = useId()
  const saveAsId = useId()
  const [saveAsName, setSaveAsName] = useState<string | null>(null)
  const [saveAsError, setSaveAsError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const isClassic = sourceId === CLASSIC_ID
  const nameError = layoutNameError(name)

  const submitSaveAs = () => {
    const candidate = (saveAsName ?? '').trim()
    const error = layoutNameError(candidate)
    if (error) return setSaveAsError(error)
    onSaveAs(candidate)
    setSaveAsName(null)
    setSaveAsError(null)
  }

  return (
    <header className="flex flex-col gap-2 border-b border-mtg-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={titleId} className="mr-2 text-base font-medium text-mtg-text">
          Label layout editor
        </h2>
        <select
          aria-label="Layout"
          value={sourceId}
          onChange={e => onPick(e.target.value)}
          className={`${inputClasses} w-auto max-w-[220px]`}
        >
          <option value={CLASSIC_ID}>Classic</option>
          {layouts.map(layout => (
            <option key={layout.id} value={layout.id}>
              {layout.name}
            </option>
          ))}
        </select>
        {!isClassic && (
          <div className="flex flex-col">
            <label htmlFor={nameId} className="sr-only">
              Layout name
            </label>
            <input
              id={nameId}
              type="text"
              value={name}
              aria-invalid={nameError !== null}
              aria-describedby={nameError ? nameErrorId : undefined}
              onChange={e => onNameChange(e.target.value)}
              className={`${inputClasses} w-48`}
            />
            {nameError && (
              <span id={nameErrorId} className="text-xs text-red-500">
                {nameError}
              </span>
            )}
          </div>
        )}
        <div className="ml-auto">
          <CloseIconButton onClick={onClose} buttonRef={closeRef} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={editorButtonClass} disabled={!canUndo} onClick={onUndo}>
          Undo
        </button>
        <button type="button" className={editorButtonClass} disabled={!canRedo} onClick={onRedo}>
          Redo
        </button>
        {!isClassic && (
          <button
            type="button"
            className={editorButtonClass}
            disabled={!dirty || saveBlocker !== null || nameError !== null}
            title={saveBlocker ?? undefined}
            onClick={onSave}
          >
            Save
          </button>
        )}
        <button
          type="button"
          className={editorButtonClass}
          disabled={saveBlocker !== null}
          title={saveBlocker ?? undefined}
          onClick={() => {
            setSaveAsName(isClassic ? 'My layout' : `${name} copy`)
            setSaveAsError(null)
          }}
        >
          Save as…
        </button>
        <button type="button" className={editorButtonClass} disabled={!dirty} onClick={onReset}>
          Reset
        </button>
        {!isClassic && (
          <button
            type="button"
            className={editorButtonClass}
            onClick={() => setConfirmingDelete(true)}
          >
            Delete layout
          </button>
        )}
        <span className="mx-1 h-6 w-px bg-mtg-border" aria-hidden="true" />
        <label className={`${editorButtonClass} flex cursor-pointer items-center has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-mtg-accent`}>
          Import…
          <input
            type="file"
            accept=".json,application/json"
            aria-label="Import layout file"
            className="sr-only"
            onChange={e => {
              const file = e.target.files?.[0]
              if (file) onImport(file)
              e.target.value = ''
            }}
          />
        </label>
        <button
          type="button"
          className={editorButtonClass}
          disabled={saveBlocker !== null}
          title={saveBlocker ?? undefined}
          onClick={onExport}
        >
          Export
        </button>
        <button
          type="button"
          className={editorButtonClass}
          disabled={previewBlocker !== null}
          title={previewBlocker ?? undefined}
          onClick={onPreview}
        >
          Preview PDF
        </button>
      </div>

      {isClassic && (
        <p className="text-xs text-mtg-text-muted">
          Classic is built in: save your changes as a new layout.
        </p>
      )}

      {saveAsName !== null && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={e => {
            e.preventDefault()
            submitSaveAs()
          }}
        >
          <label htmlFor={saveAsId} className="text-sm text-mtg-text">
            New layout name
          </label>
          <input
            id={saveAsId}
            type="text"
            value={saveAsName}
            autoFocus
            onChange={e => setSaveAsName(e.target.value)}
            className={`${inputClasses} w-56`}
          />
          <button type="submit" className={editorButtonClass}>
            Save copy
          </button>
          <button type="button" className={editorButtonClass} onClick={() => setSaveAsName(null)}>
            Cancel
          </button>
          {saveAsError && <span className="text-xs text-red-500">{saveAsError}</span>}
        </form>
      )}

      {confirmingDelete && (
        <div role="alertdialog" aria-label="Delete layout" className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-mtg-text">Delete {name} from this browser?</span>
          <button
            type="button"
            className={`${editorButtonClass} text-red-500`}
            autoFocus
            onClick={() => {
              setConfirmingDelete(false)
              onDelete()
            }}
          >
            Delete {name}
          </button>
          <button type="button" className={editorButtonClass} onClick={() => setConfirmingDelete(false)}>
            Keep it
          </button>
        </div>
      )}
    </header>
  )
}
```

Note the label/`aria-label`: the Save-as input's accessible name is "New layout name"; the layout-name input's is "Layout name" (its label is visually hidden).

- [ ] **Step 5: Implement useFontsFailed.ts**

Create `frontend/src/components/LabelLayoutEditor/useFontsFailed.ts`:

```ts
import { useEffect, useState } from 'react'
import { FONT_IDS } from '../../types/labelLayout'

/**
 * Whether any bundled label font failed to load: the canvas then draws with a
 * fallback font, and the PDF (which embeds its own) can differ from it.
 */
export function useFontsFailed(): boolean {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.load) return
    let live = true
    void Promise.all(FONT_IDS.map(id => document.fonts.load(`12px "${id}"`))).then(
      faces => {
        if (live && faces.some(found => found.length === 0)) setFailed(true)
      },
      () => {
        if (live) setFailed(true)
      }
    )
    return () => {
      live = false
    }
  }, [])
  return failed
}
```

- [ ] **Step 6: Run the tests, lint and format**

Run: `bun run test -- src/components/LabelLayoutEditor && bun run lint && bunx prettier --write src/components/LabelLayoutEditor && bun run format:check`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/components/LabelLayoutEditor/SampleBar.tsx frontend/src/components/LabelLayoutEditor/EditorToolbar.tsx frontend/src/components/LabelLayoutEditor/EditorToolbar.test.tsx frontend/src/components/LabelLayoutEditor/useFontsFailed.ts
git commit -m "feat(frontend): layout editor toolbar and sample bar"
```

---

### Task 13: The editor dialog, opened from the Label Layout card

Wire everything into a full-screen dialog and open it from the Label Layout card's new **Edit…** button (lazy-loaded, so react-moveable stays out of the template panel's chunk). The dialog edits the layout labels print with: Classic (a read-only start that must be saved under a new name) or a saved layout. Picking, saving, importing or deleting a layout in the editor also selects it for printing.

**Files:**
- Create: `frontend/src/components/LabelLayoutEditor/LabelLayoutEditor.tsx`
- Create: `frontend/src/components/LabelLayoutEditor/LabelLayoutEditor.test.tsx`
- Modify: `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.tsx`
- Modify: `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.test.tsx`
- Modify: `frontend/src/components/TemplateCustomizer/TemplateCustomizer.tsx`
- Modify: `frontend/CLAUDE.md`

**Interfaces:**
- Consumes: everything above; `useModalDialog`, `ModalFrame`; `classicLayout`; `validateLayout`, `parseLayoutJson`; `LabelLayoutsApi`, `STORAGE_ERROR` (Task 2); `downloadLayout`, `readLayoutFile` (Task 2); `presetTemplate` (`../../constants/templates`); `customTemplateToBackendFormat` (`../../utils/unitConversion`).
- Produces:

```ts
export type PdfTemplate = Pick<GeneratePDFOptions, 'template' | 'customTemplate'>
export interface LabelLayoutEditorProps {
  api: LabelLayoutsApi
  geometry: LabelGeometry
  /** At least one. */
  samples: LayoutSample[]
  pdfTemplate: PdfTemplate
  unit: TemplateMeasurementUnit
  onClose: () => void
}
export function LabelLayoutEditor(props: LabelLayoutEditorProps): JSX.Element
```

`LabelLayoutPicker` gains required props `pdfTemplate: PdfTemplate` and `unit: TemplateMeasurementUnit`.

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/components/LabelLayoutEditor/LabelLayoutEditor.test.tsx`:

```tsx
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LabelLayoutEditor } from './LabelLayoutEditor'
import { useLabelLayouts } from '../../hooks/useLabelLayouts'
import { labelGeometry } from '../../utils/templateUtils'
import { classicLayout } from '../../utils/layoutEngine/classic'
import type { LayoutSample } from '../../types/labelLayout'

vi.mock('react-moveable', () => ({ default: () => null }))
vi.mock('react-selecto', () => ({ default: () => null }))
const generatePDF = vi.fn()
vi.mock('../../api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  generatePDF: (options: unknown) => generatePDF(options),
}))

const geometry = labelGeometry('avery5160', false, null)
const withId: LayoutSample = {
  id: 'set-1',
  item: { name: 'Bloomburrow', code: 'blb', released_at: '2024-08-02' },
}
const withoutId: LayoutSample = { item: { name: 'Duskmourn: House of Horror', code: 'dsk' } }

function setup(samples: LayoutSample[] = [withoutId]) {
  const hook = renderHook(() => useLabelLayouts())
  const onClose = vi.fn()
  const view = render(
    <LabelLayoutEditor
      api={hook.result.current}
      geometry={geometry}
      samples={samples}
      pdfTemplate={{ template: 'avery5160' }}
      unit="in"
      onClose={onClose}
    />
  )
  const rerender = () =>
    view.rerender(
      <LabelLayoutEditor
        api={hook.result.current}
        geometry={geometry}
        samples={samples}
        pdfTemplate={{ template: 'avery5160' }}
        unit="in"
        onClose={onClose}
      />
    )
  return { hook, onClose, rerender }
}

const dialog = () => screen.getByRole('dialog', { name: 'Label layout editor' })
const frames = () => screen.queryAllByRole('button', { name: /block:/ })

afterEach(() => generatePDF.mockReset())

describe('LabelLayoutEditor', () => {
  it('opens on Classic for the current template', () => {
    setup()
    expect(screen.getByLabelText('Layout')).toHaveValue('classic')
    expect(screen.getByText(/Classic is built in/)).toBeInTheDocument()
    expect(frames().length).toBeGreaterThan(0)
  })

  it('adds a block from the palette and undoes it', async () => {
    setup()
    const before = frames().length
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Fields' })).getByRole('button', { name: 'Card count' }))
    // Card count is empty on the sample, so its block is hidden: count via Show hidden.
    await userEvent.click(screen.getByLabelText('Show hidden blocks'))
    const withHidden = frames().length
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(frames().length).toBe(withHidden - 1)
    expect(before).toBeLessThanOrEqual(withHidden - 1)
  })

  it('edits the selected block and shows it on the label', async () => {
    setup()
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Fields' })).getByRole('button', { name: 'Free text' }))
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Hello' } })
    expect(within(dialog()).getByText('Hello')).toBeInTheDocument()
  })

  it('saves Classic changes as a new layout and selects it for printing', async () => {
    const { hook } = setup()
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Fields' })).getByRole('button', { name: 'Free text' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save as…' }))
    const input = screen.getByLabelText('New layout name')
    await userEvent.clear(input)
    await userEvent.type(input, 'Mine')
    await userEvent.click(screen.getByRole('button', { name: 'Save copy' }))
    expect(hook.result.current.layouts.map(l => l.name)).toEqual(['Mine'])
    expect(hook.result.current.selectedLayout?.name).toBe('Mine')
    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled()
  })

  it('asks before closing with unsaved changes', async () => {
    const { onClose } = setup()
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Fields' })).getByRole('button', { name: 'Free text' }))
    // Escape first clears the selection, then asks.
    await userEvent.keyboard('{Escape}')
    await userEvent.keyboard('{Escape}')
    expect(screen.getByText(/discard unsaved changes/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('closes at once without changes', async () => {
    const { onClose } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('resets to the saved version', async () => {
    setup()
    const classicCount = frames().length
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Fields' })).getByRole('button', { name: 'Free text' }))
    expect(frames().length).toBe(classicCount + 1)
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(frames().length).toBe(classicCount)
  })

  it('deletes a saved layout and goes back to Classic', async () => {
    const { hook, rerender } = setup()
    act(() => {
      hook.result.current.saveLayout({ ...classicLayout(geometry), id: 'saved', name: 'Saved' })
    })
    rerender()
    await userEvent.selectOptions(screen.getByLabelText('Layout'), 'saved')
    rerender()
    expect(screen.getByLabelText('Layout name')).toHaveValue('Saved')
    await userEvent.click(screen.getByRole('button', { name: 'Delete layout' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete Saved' }))
    rerender()
    expect(hook.result.current.layouts).toEqual([])
    expect(screen.getByLabelText('Layout')).toHaveValue('classic')
  })

  it('previews the real PDF for a sample with a set id', async () => {
    generatePDF.mockReturnValue(new Promise(() => {}))
    setup([withId])
    await userEvent.click(screen.getByRole('button', { name: 'Preview PDF' }))
    expect(screen.getByRole('region', { name: 'PDF preview' })).toBeInTheDocument()
    expect(generatePDF).toHaveBeenCalledWith(
      expect.objectContaining({
        viewMode: 'sets',
        setIds: ['set-1'],
        template: 'avery5160',
        placeholders: 0,
        labelLayout: expect.objectContaining({ version: 1 }),
      })
    )
    await userEvent.click(screen.getByRole('button', { name: 'Back to editor' }))
    expect(screen.queryByRole('region', { name: 'PDF preview' })).not.toBeInTheDocument()
  })

  it('cannot preview the built-in sample, which has no set id', () => {
    setup([withoutId])
    expect(screen.getByRole('button', { name: 'Preview PDF' })).toBeDisabled()
  })

  it('imports a layout file and opens it', async () => {
    const { hook } = setup()
    const json = JSON.stringify({ ...classicLayout(geometry), id: 'x', name: 'Imported' })
    await userEvent.upload(
      screen.getByLabelText('Import layout file'),
      new File([json], 'imported.json', { type: 'application/json' })
    )
    expect(hook.result.current.layouts.map(l => l.name)).toEqual(['Imported'])
    expect(await screen.findByDisplayValue('Imported')).toBeInTheDocument()
  })

  it('refuses an empty layout with a hint', async () => {
    setup()
    await userEvent.click(screen.getByLabelText('Show hidden blocks'))
    for (const frame of frames()) fireEvent.pointerDown(frame, { shiftKey: true })
    await userEvent.keyboard('{Delete}')
    expect(frames()).toHaveLength(0)
    expect(screen.getByText(/Add a field to start/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save as…' })).toBeDisabled()
  })
})
```

The import test relies on the dialog reading the hook's new layouts after `api.importLayout`: the editor keeps the imported layout it got back from `importLayout`, so it does not need a rerender. The delete test rerenders so the editor sees the hook's new `layouts`.

The `{Delete}` key in the last test is dispatched to the focused element: after the Shift-presses focus is on `<body>`, outside the dialog. If the shortcut doesn't fire, focus a frame first (`frames()[0].focus()` inside `act`) — keep the assertion.

In `LabelLayoutPicker.test.tsx`, every render of the picker needs the two new props: add `pdfTemplate={{ template: 'avery5160' }} unit="in"` wherever it renders `<LabelLayoutPicker`, and add (mocking the drag libraries at the top of the file, as above):

```tsx
  it('opens the editor', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Edit…' }))
    expect(await screen.findByRole('dialog', { name: 'Label layout editor' })).toBeInTheDocument()
  })
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run test -- src/components/LabelLayoutEditor/LabelLayoutEditor.test.tsx src/components/LabelLayoutPicker`
Expected: FAIL (module not found; no Edit button).

- [ ] **Step 3: Implement LabelLayoutEditor.tsx**

Create `frontend/src/components/LabelLayoutEditor/LabelLayoutEditor.tsx`:

```tsx
import { useEffect, useId, useMemo, useReducer, useRef, useState } from 'react'
import type { GeneratePDFOptions } from '../../api/client'
import { STORAGE_ERROR, type LabelLayoutsApi } from '../../hooks/useLabelLayouts'
import { useModalDialog } from '../../hooks/useModalDialog'
import type { TemplateMeasurementUnit } from '../../types'
import {
  CLASSIC_ID,
  type LabelGeometry,
  type LabelLayout,
  type LayoutSample,
} from '../../types/labelLayout'
import { downloadLayout, readLayoutFile } from '../../utils/layoutFile'
import { classicLayout } from '../../utils/layoutEngine/classic'
import { LAYOUT_BOUNDS, parseLayoutJson, validateLayout } from '../../utils/layoutValidation'
import { ModalFrame } from '../Modal/ModalFrame'
import { editorButtonClass } from './controls'
import { EditorCanvas, type Zoom } from './EditorCanvas'
import { editorReducer, initEditorState } from './editorState'
import { EditorToolbar } from './EditorToolbar'
import { newBlock, type PaletteFieldId } from './fieldCatalog'
import { FieldPalette, type InsertTarget } from './FieldPalette'
import { newBlockId, type Point } from './geometry'
import { PdfPreviewPanel } from './PdfPreviewPanel'
import { PropertiesPanel } from './PropertiesPanel'
import { SampleBar } from './SampleBar'
import { sampleLabel, sampleRequest, type SampleKind } from './samples'
import { useEditorShortcuts } from './useEditorShortcuts'
import { useFontsFailed } from './useFontsFailed'

export type PdfTemplate = Pick<GeneratePDFOptions, 'template' | 'customTemplate'>

export interface LabelLayoutEditorProps {
  api: LabelLayoutsApi
  geometry: LabelGeometry
  /** At least one. */
  samples: LayoutSample[]
  pdfTemplate: PdfTemplate
  unit: TemplateMeasurementUnit
  onClose: () => void
}

/** The layout being edited: CLASSIC_ID or a saved layout's id, and its saved version. */
interface Source {
  id: string
  layout: LabelLayout
}

/** Two layouts are the same edit when everything but their ids is. */
function sameLayout(a: LabelLayout, b: LabelLayout): boolean {
  return JSON.stringify({ ...a, id: '' }) === JSON.stringify({ ...b, id: '' })
}

const CENTER: Point = { x: 0.5, y: 0.5 }

/** The label layout editor, as a full-screen dialog. Mount only while open. */
export function LabelLayoutEditor({
  api,
  geometry,
  samples,
  pdfTemplate,
  unit,
  onClose,
}: LabelLayoutEditorProps) {
  const titleId = useId()
  const classic = useMemo(() => classicLayout(geometry), [geometry])
  const [source, setSource] = useState<Source>(() =>
    api.selectedLayout
      ? { id: api.selectedLayout.id, layout: api.selectedLayout }
      : { id: CLASSIC_ID, layout: classic }
  )
  const [state, dispatch] = useReducer(editorReducer, source.layout, initEditorState)
  const [sampleIndex, setSampleIndex] = useState(0)
  const [kind, setKind] = useState<SampleKind>('set')
  const [showHidden, setShowHidden] = useState(false)
  const [zoom, setZoom] = useState<Zoom>('fit')
  const [pending, setPending] = useState<{ message: string; run: () => void } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [previewRequest, setPreviewRequest] = useState<GeneratePDFOptions | null>(null)
  const insertRef = useRef<InsertTarget>(null)
  const fontsFailed = useFontsFailed()

  const { draft, selection } = state
  const dirty = !sameLayout(draft, source.layout)
  const validation = useMemo(() => validateLayout(draft), [draft])
  const sample = samples[Math.min(sampleIndex, samples.length - 1)]
  const label = useMemo(() => sampleLabel(sample, kind), [sample, kind])
  const request = sampleRequest(sample, kind)

  const saveBlocker =
    draft.blocks.length === 0
      ? 'Add a field to the label first: an empty layout can\'t be saved'
      : validation.ok
        ? null
        : validation.error
  const previewBlocker = !request
    ? 'Pick one of your sets as the sample to preview the PDF'
    : saveBlocker

  /** Run `action` now, or after the user agrees to drop unsaved changes. */
  const guard = (message: string, action: () => void) => {
    if (dirty) setPending({ message, run: action })
    else action()
  }

  const requestClose = () => {
    if (pending) return setPending(null)
    if (previewRequest) return setPreviewRequest(null)
    if (selection.length > 0) return dispatch({ type: 'select', ids: [] })
    guard('Close the editor and discard unsaved changes?', onClose)
  }
  const { dialogRef, initialFocusRef } = useModalDialog<HTMLButtonElement>(requestClose)
  useEditorShortcuts(dialogRef, dispatch, previewRequest === null && pending === null)

  // Leaving the page with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const open = (id: string, layout: LabelLayout) => {
    setSource({ id, layout })
    dispatch({ type: 'load', layout })
    setPreviewRequest(null)
  }

  const pick = (id: string) =>
    guard('Open another layout and discard unsaved changes?', () => {
      const layout = id === CLASSIC_ID ? classic : api.layouts.find(l => l.id === id)
      if (!layout) return
      api.select(id)
      setNotice(null)
      open(id, layout)
    })

  const save = () => {
    if (!validation.ok || source.id === CLASSIC_ID) return
    const layout = { ...validation.layout, id: source.id }
    if (!api.saveLayout(layout)) return setNotice(`Can't save: ${STORAGE_ERROR}`)
    api.select(layout.id)
    setSource({ id: layout.id, layout })
    setNotice(`Saved ${layout.name}.`)
  }

  const saveAs = (name: string) => {
    if (!validation.ok) return
    const layout = { ...validation.layout, id: crypto.randomUUID(), name }
    if (!api.saveLayout(layout)) return setNotice(`Can't save: ${STORAGE_ERROR}`)
    api.select(layout.id)
    dispatch({ type: 'layout', patch: { name } })
    setSource({ id: layout.id, layout })
    setNotice(`Saved ${name}.`)
  }

  const remove = () => {
    if (!api.deleteLayout(source.id)) return setNotice(`Can't delete: ${STORAGE_ERROR}`)
    setNotice(null)
    open(CLASSIC_ID, classic)
  }

  const importFile = async (file: File) => {
    const read = await readLayoutFile(file)
    if (!read.ok) return setNotice(`Can't import ${file.name}: ${read.error}`)
    // Check it before asking to drop unsaved changes for it.
    const parsed = parseLayoutJson(read.text)
    if (!parsed.ok) return setNotice(`Can't import ${file.name}: ${parsed.error}`)
    guard('Import this layout and discard unsaved changes?', () => {
      const result = api.importLayout(read.text)
      if (!result.ok) return setNotice(`Can't import ${file.name}: ${result.error}`)
      setNotice(`Imported ${result.layout.name}.`)
      open(result.layout.id, result.layout)
    })
  }

  const addField = (field: PaletteFieldId, at: Point = CENTER) => {
    if (draft.blocks.length >= LAYOUT_BOUNDS.blocks.max) {
      return setNotice(`A layout holds at most ${LAYOUT_BOUNDS.blocks.max} blocks.`)
    }
    dispatch({ type: 'add', block: newBlock(field, at, newBlockId(draft.blocks.map(b => b.id))) })
  }

  const preview = () => {
    if (!request || !validation.ok) return
    setPreviewRequest({ ...request, ...pdfTemplate, placeholders: 0, labelLayout: validation.layout })
  }

  return (
    <ModalFrame
      dialogRef={dialogRef}
      onClose={requestClose}
      labelledBy={titleId}
      backdropClassName="bg-black/70"
      panelClassName="flex h-[94vh] w-[min(1400px,96vw)] flex-col overflow-hidden rounded-lg border border-mtg-border bg-mtg-card-bg shadow-xl"
    >
      <EditorToolbar
        titleId={titleId}
        closeRef={initialFocusRef}
        layouts={api.layouts}
        sourceId={source.id}
        onPick={pick}
        name={draft.name}
        onNameChange={name => dispatch({ type: 'layout', patch: { name }, mergeKey: 'name' })}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        dirty={dirty}
        saveBlocker={saveBlocker}
        onSave={save}
        onSaveAs={saveAs}
        onDelete={remove}
        onReset={() => dispatch({ type: 'replace', layout: source.layout })}
        onExport={() => validation.ok && downloadLayout(validation.layout)}
        onImport={file => void importFile(file)}
        previewBlocker={previewBlocker}
        onPreview={preview}
        onClose={requestClose}
      />

      {pending && (
        <div
          role="alertdialog"
          aria-label="Unsaved changes"
          className="flex flex-wrap items-center gap-2 border-b border-mtg-border bg-mtg-bg px-3 py-2"
        >
          <span className="text-sm text-mtg-text">{pending.message}</span>
          <button
            type="button"
            autoFocus
            className={`${editorButtonClass} text-red-500`}
            onClick={() => {
              const { run } = pending
              setPending(null)
              run()
            }}
          >
            Discard changes
          </button>
          <button type="button" className={editorButtonClass} onClick={() => setPending(null)}>
            Keep editing
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="border-b border-mtg-border px-3 py-1.5 text-sm text-mtg-text">
          {notice}
        </p>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-auto p-3 lg:grid-cols-[200px_minmax(0,1fr)_300px]">
        <aside className="order-2 min-h-0 overflow-auto lg:order-1">
          <FieldPalette onAdd={field => addField(field)} insertRef={insertRef} />
        </aside>
        <main className="order-1 flex min-h-[320px] flex-col gap-2 lg:order-2">
          {previewRequest ? (
            <PdfPreviewPanel request={previewRequest} onClose={() => setPreviewRequest(null)} />
          ) : (
            <>
              <SampleBar
                samples={samples}
                sampleIndex={sampleIndex}
                onSampleChange={setSampleIndex}
                kind={kind}
                onKindChange={setKind}
                showHidden={showHidden}
                onShowHiddenChange={setShowHidden}
                zoom={zoom}
                onZoomChange={setZoom}
              />
              {fontsFailed && (
                <p className="text-xs text-amber-500">
                  Some fonts didn&apos;t load: the preview may differ from the PDF.
                </p>
              )}
              {saveBlocker && (
                <p role="alert" className="text-xs text-red-500">
                  {draft.blocks.length === 0
                    ? 'Add a field to start: drag one from the left onto the label.'
                    : saveBlocker}
                </p>
              )}
              <div className="min-h-[240px] flex-1">
                <EditorCanvas
                  layout={draft}
                  selection={selection}
                  dispatch={dispatch}
                  width={geometry.label_width}
                  height={geometry.label_height}
                  sample={label}
                  zoom={zoom}
                  showHidden={showHidden}
                  onDropField={addField}
                />
              </div>
              <p className="text-xs text-mtg-text-muted">
                Drag to move, drag the handles to resize; hold Alt to stop snapping. Shift-click
                or drag a box to select several. Arrows nudge (Shift: more), Delete removes,
                Ctrl/Cmd+D duplicates, Ctrl/Cmd+Z undoes.
              </p>
            </>
          )}
        </main>
        <aside className="order-3 min-h-0 overflow-auto">
          <PropertiesPanel
            layout={draft}
            selection={selection}
            dispatch={dispatch}
            unit={unit}
            labelWidth={geometry.label_width}
            labelHeight={geometry.label_height}
            insertRef={insertRef}
          />
        </aside>
      </div>
    </ModalFrame>
  )
}
```

Notes for the implementer:
- The sample shown first is `samples[0]`: the user's first selected set, or the longest-named set when none is selected (Task 5's order), so the editor opens on the same label as the card's preview. The spec's "default: a set with a long name" is met when nothing is selected; with a selection the user's own set wins, and the long-named one is always in the list.
- The real-PDF preview replaces the canvas inside the editor (with "Back to editor") instead of opening a second dialog on top: two stacked `useModalDialog`s would both act on one Escape.
- The `role="alert"` paragraph for an empty layout is the hint the spec asks for ("the editor shows a hint instead").

- [ ] **Step 4: Open the editor from the picker**

In `frontend/src/components/LabelLayoutPicker/LabelLayoutPicker.tsx`:

1. Change the React import to `import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react'` and add:

```ts
import type { TemplateMeasurementUnit } from '../../types'
import type { PdfTemplate } from '../LabelLayoutEditor/LabelLayoutEditor'

// The editor (and its drag libraries) loads only when it is opened.
const LabelLayoutEditor = lazy(() =>
  import('../LabelLayoutEditor/LabelLayoutEditor').then(m => ({ default: m.LabelLayoutEditor }))
)
```

2. Add to `LabelLayoutPickerProps`:

```ts
  /** The template the editor's PDF preview prints on. */
  pdfTemplate: PdfTemplate
  /** The unit positions are shown in. */
  unit: TemplateMeasurementUnit
```

and destructure them. Add `const [editing, setEditing] = useState(false)`.

3. Add an Edit button right after the `<select>`:

```tsx
        <button
          type="button"
          onClick={() => setEditing(true)}
          disabled={!validGeometry}
          className={buttonClasses}
        >
          Edit…
        </button>
```

4. At the end of the card's content (after the preview block, still inside `SettingsCard`):

```tsx
      <Suspense fallback={null}>
        {editing && (
          <LabelLayoutEditor
            api={api}
            geometry={geometry}
            samples={samples.length > 0 ? samples : [DEFAULT_LAYOUT_SAMPLE]}
            pdfTemplate={pdfTemplate}
            unit={unit}
            onClose={() => setEditing(false)}
          />
        )}
      </Suspense>
```

Importing only a type from the editor module (`PdfTemplate`) does not pull the editor into the picker's chunk (`import type` is erased).

In `frontend/src/components/TemplateCustomizer/TemplateCustomizer.tsx`, import `presetTemplate` from `../../constants/templates` and `customTemplateToBackendFormat` from `../../utils/unitConversion` if not already imported, and below `geometry` add:

```ts
  // What the editor's PDF preview prints on: the same template PDFGenerator sends.
  const pdfTemplate = useMemo(
    () => ({
      template: presetTemplate(templateId).id,
      customTemplate:
        useCustomTemplate && customTemplate
          ? customTemplateToBackendFormat(customTemplate)
          : undefined,
    }),
    [templateId, useCustomTemplate, customTemplate]
  )
```

and pass `pdfTemplate={pdfTemplate}` and `unit={template.unit}` to `<LabelLayoutPicker>`. (`template` is the customizer's working copy, which carries the unit the user edits in; check its name in the file.)

- [ ] **Step 5: Document the editor**

In `frontend/CLAUDE.md`, append to the "Label layouts" paragraph:

```markdown
The editor (`src/components/LabelLayoutEditor/`, a lazy chunk opened from the Label Layout card) keeps its state in a reducer with undo history (`editorState.ts`); the canvas lays react-moveable/react-selecto frames over `LabelRender` and commits a drag once, at its end, by measuring the DOM. Its PDF preview frames a `blob:` URL, which is why `vercel.json`'s CSP has `frame-src 'self' blob:`.
```

- [ ] **Step 6: Run everything**

Run (in `frontend/`): `bun run test && bun run lint && bun run format:check && bun run build`
Expected: all PASS.

Then check the bundle (in `frontend/`):

```bash
grep -l "moveable-control-box" dist/assets/*.js
grep -l "defaultWidth" dist/assets/*.js
```

Expected: the first lists only a `LabelLayoutEditor-*.js` chunk; the second lists no `index-*.js` file (the width table stays in the lazy chunks). If moveable shows up elsewhere, a static import of the editor module crept in: find it with `grep -rn "LabelLayoutEditor'" src --include=*.tsx | grep -v "import type"`.

- [ ] **Step 7: Commit**

```bash
git add frontend/src frontend/CLAUDE.md
git commit -m "feat(frontend): label layout editor"
```

---

### Task 14: Check it in a real browser

jsdom can't drag or lay out, so react-moveable, react-selecto, snapping, fonts and the PDF frame are checked by hand. This task is for the controller, not a subagent.

- [ ] **Step 1: Run the app**

Use the user's running `make dev` if it is up (backend :8080, frontend :5173); otherwise start it from the repo root. Open http://localhost:5173, select two or three sets (one with a long name), open **Template** → Label Layout card → **Edit…**.

- [ ] **Step 2: Walk the editor**

Check, and note anything that doesn't hold:

1. The dialog opens on Classic; the canvas shows the first selected set with its icon; frames sit over the drawn text.
2. Drag a frame: it moves, snaps to label edges/centres and other frames (guide lines show), stops at the label edge; Alt+drag doesn't snap. Release: the text re-flows; Undo moves it back; Redo again.
3. Resize from each of the 8 handles; a locked block shows the box but doesn't move.
4. Rubber-band select two frames on the empty canvas; drag them together; Shift-click adds/removes.
5. Drag **Set code** from the palette onto the label: a block appears at the drop point. Click into its Text input, click **Release date** in the palette: `{released}` is inserted at the caret.
6. Arrows nudge, Shift+arrows nudge more, Delete removes, Cmd/Ctrl+D duplicates, Cmd/Ctrl+Z / Shift+Z undo/redo; none of them fire while typing in an input. Escape clears the selection, then asks before closing with changes.
7. Sample bar: each label kind shows the right blocks (letter on Letter divider, mana symbol on Type divider and Types tab); "Show hidden blocks" fades the rest in; zoom Fit/100–400 %.
8. Save as "Test", close, reopen: "Test" opens; the card's preview and the PDF button use it.
9. **Preview PDF** on Avery 5160, on an A4 template (L7157) and on a custom template: the frame shows the label; text matches the canvas except for kerning.
10. Narrow the window below `lg`: the canvas comes first, palette and properties stack under it.
11. Console: no errors or React warnings.

- [ ] **Step 3: Check the CSP change against production headers**

`vite dev` sends no CSP, so step 9 doesn't prove the header. Build and serve `dist/` with the production policy, using a scratch script (in the session scratchpad, not the repo) that serves `frontend/dist` with the `Content-Security-Policy` value from `vercel.json` plus `http://localhost:8080` added to `connect-src`, open the editor and preview the PDF: it must show in the frame. Then remove `frame-src 'self' blob:` from the served header and confirm the frame is blocked (so the test proves the directive matters).

- [ ] **Step 4: Fix what the walk found**

Anything broken goes back through a fix subagent with the failing step written as a reproduction, then re-check that step.
