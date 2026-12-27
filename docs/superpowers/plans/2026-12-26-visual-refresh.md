# Visual Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **As built:** one PR, not two. The set symbols on groups (Task 6) and the new row style (Task 7) were built, then removed at the user's request. The spec describes the result.

**Goal:** Restyle the frontend (warmer colours, EB Garamond headings, gold as the one action colour, informative group headers, visible selection) without changing layout, behaviour or PDFs.

**Architecture:** Part 1 changes theme tokens and shared classes in `src/index.css`, plus the few call sites that need a different class, and ships as its own PR. Part 2 changes the toolbar, group headers and rows. Group symbols are computed by a pure helper in the Sets tab and passed down as an optional prop, so the grouped list knows nothing about sets.

**Tech Stack:** React 19, TypeScript, Tailwind CSS 4, Vite 8, Vitest, Playwright, Bun; fontTools through `uv` for the font.

**Spec:** `docs/superpowers/specs/2026-12-26-visual-refresh-design.md`

## Global Constraints

- No change to layout, behaviour, stored data, the API or the PDF. No new dependencies.
- The label canvas and the label and page previews stand for paper: don't restyle them.
- Colours live in the `mtg-*` tokens and shared classes of `frontend/src/index.css`; call sites add layout only.
- Text reaches 4.5:1 on every surface it sits on.
- Heading font: EB Garamond Bold subset, family `EBGaramondHeading`, fallbacks Georgia and serif, under 40 KB.
- `index.html`'s static header has the same classes as `Header.tsx` (`staticShell.test.tsx` checks).
- Don't edit the inline `<script>` in `index.html`: its hash is in `vercel.json`'s CSP.
- Button copy is sentence case: "Select all", "Deselect all", "Select group", "Deselect group".
- Style: single quotes, no semicolons, 100 columns.
- Commands run from `frontend/` unless a step says otherwise.
- `backend/static/images/versions.json` has an unrelated uncommitted change. Stage files by name; never `git add -A` or `git commit -a`.
- Commit messages end with:
  ```
  Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01LR9BUhZz4RKTUcD1JLnt68
  ```

## File Structure

| File | Role |
|---|---|
| `backend/scripts/web_fonts.py` | also writes the heading subset |
| `frontend/src/assets/EBGaramond-Heading.woff2` | new, generated. Outside `assets/fonts/`, which must hold exactly the backend's fonts |
| `frontend/src/index.css` | tokens, heading font, shared classes |
| `frontend/src/__tests__/theme.test.ts` | new: heading font and text contrast |
| `frontend/index.html`, `frontend/public/404.html` | static copies of the bar's look, font preload |
| `frontend/src/components/Layout/{Header,NavButton}.tsx` | flat bar, plain gold badge |
| `frontend/src/components/TemplateCustomizer/*.tsx`, `SetFilterCustomizer.tsx` | panel background, plain buttons, icon colour |
| `frontend/src/components/ListToolbar/ListToolbar.tsx`, `ViewToggle/ViewToggle.tsx` | counter and tabs |
| `frontend/src/utils/groupSymbols.ts` | new: a group's first distinct symbols (pure) |
| `frontend/src/components/AccordionGroup/AccordionGroup.tsx` | group header |
| `frontend/src/components/GroupedChecklist/*.tsx`, `SetList.tsx`, `SetItem.tsx` | counts, symbols, rows |
| `frontend/src/components/LoadingSkeleton.tsx` | matches the new sizes |

---

# PR 1: colours, font and shared classes

Branch `feat/visual-refresh` (exists, from `main`, holds the spec and this plan).

### Task 1: Heading font

**Files:**
- Modify: `backend/scripts/web_fonts.py`, `frontend/src/index.css`, `frontend/index.html`
- Create: `frontend/src/assets/EBGaramond-Heading.woff2` (generated)
- Test: `frontend/src/__tests__/theme.test.ts`

**Interfaces:**
- Produces: theme token `--font-heading` (utility `font-heading`); class `group-title`, used in Task 6.

- [ ] **Step 1: Write the failing test**

Create `frontend/src/__tests__/theme.test.ts`:

```ts
// @vitest-environment node
/** The theme in src/index.css: the heading font it ships, and text that stays readable. */
/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)))
const css = read('src/index.css').toString('utf8')

describe('heading font', () => {
  const FONT = 'src/assets/EBGaramond-Heading.woff2'

  it('is a small WOFF2, since it is on the first screen', () => {
    const font = read(FONT)
    expect(font.subarray(0, 4).toString('latin1')).toBe('wOF2')
    expect(font.length).toBeLessThan(40 * 1024)
  })

  it('is declared, and preloaded from the same file', () => {
    expect(css).toContain("font-family: 'EBGaramondHeading';")
    expect(css).toContain("url('./assets/EBGaramond-Heading.woff2')")
    expect(read('index.html').toString('utf8')).toContain(`href="/${FONT}"`)
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `bunx vitest run src/__tests__/theme.test.ts`
Expected: FAIL, `ENOENT ... EBGaramond-Heading.woff2`

- [ ] **Step 3: Generate the subset**

In `backend/scripts/web_fonts.py`, replace the docstring's first paragraph and add the subset:

```python
"""Convert backend/fonts/*.ttf to WOFF2 for the frontend's label previews.

WOFF2 is the same font in a compressed wrapper: no glyph or metric changes, so
the preview still matches the PDF. ``sources.json`` records the hash of the TTF
each file was made from; a frontend test compares it with backend/fonts/.

Also writes a small subset of EB Garamond Bold for the app's own headings.

Run from frontend/:  bun run layout:sync
"""
```

```python
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
SOURCE_DIR = ROOT / "backend" / "fonts"
TARGET_DIR = ROOT / "frontend" / "src" / "assets" / "fonts"

HEADING_SOURCE = SOURCE_DIR / "EBGaramond-Bold.ttf"
HEADING_TARGET = ROOT / "frontend" / "src" / "assets" / "EBGaramond-Heading.woff2"
# Basic Latin and the punctuation the app's headings may use.
HEADING_CHARACTERS = [*range(0x20, 0x7F), 0xA0, *map(ord, "×–—‘’“”…")]


def write_heading_font() -> None:
    font = TTFont(HEADING_SOURCE, recalcTimestamp=False)
    subsetter = subset.Subsetter()
    subsetter.populate(unicodes=HEADING_CHARACTERS)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(HEADING_TARGET)
    print(f"{HEADING_TARGET.name}: {HEADING_TARGET.stat().st_size} bytes")
```

End `main()` with `write_heading_font()`.

Run: `bun run layout:sync && git status --short`
Expected: `EBGaramond-Heading.woff2: 14732 bytes` or close, and no changed file besides the script, the new font, the test and `versions.json`.

- [ ] **Step 4: Declare and use it**

In `src/index.css`, add to `@theme` above `--ease-out`:

```css
  /* The font Classic prints set names in. */
  --font-heading: 'EBGaramondHeading', Georgia, 'Times New Roman', serif;
```

Replace `.card-title` and `.modal-title`, and add `.group-title`:

```css
  .card-title {
    @apply flex items-center gap-2 font-heading text-lg leading-tight font-bold text-mtg-text;
  }
```

```css
  .modal-title {
    @apply font-heading text-xl font-bold text-mtg-text;
  }
  /* The name of a folding group in a list. */
  .group-title {
    @apply font-heading text-xl leading-tight font-bold;
  }
```

Add `font-family: var(--font-heading);` as the first line of `.navbar-brand`. Above the "Label layout fonts" comment, add:

```css
/* The app's headings: a subset of EB Garamond Bold (bun run layout:sync), preloaded in index.html. */
@font-face {
  font-family: 'EBGaramondHeading';
  src: url('./assets/EBGaramond-Heading.woff2') format('woff2');
  font-weight: 700;
  font-display: swap;
}
```

In `index.html`, add after the `dns-prefetch` link:

```html
    <!-- The brand and headings. Vite rewrites the path to the built file, the one the CSS uses. -->
    <link
      rel="preload"
      as="font"
      type="font/woff2"
      href="/src/assets/EBGaramond-Heading.woff2"
      crossorigin
    />
```

Change the About heading's class from `text-lg font-bold text-mtg-text` to `modal-title`. In both `index.html` and `Header.tsx`, change `text-xl` to `text-2xl` in the brand's classes.

- [ ] **Step 5: Run the tests and check the build**

Run: `bunx vitest run src/__tests__ && bun run build && grep -o 'EBGaramond-Heading-[^"]*' dist/index.html && ls dist/assets | grep Heading`
Expected: PASS, and the same hashed file name twice.

- [ ] **Step 6: Commit**

```bash
git add ../backend/scripts/web_fonts.py src/assets/EBGaramond-Heading.woff2 src/index.css \
  src/__tests__/theme.test.ts index.html src/components/Layout/Header.tsx
git commit -m "feat: set headings in the font labels print in"
```

### Task 2: Colour tokens and surfaces

**Files:**
- Modify: `frontend/src/index.css`, `frontend/index.html`, `frontend/public/404.html:23`, `frontend/src/components/Layout/Header.tsx:95`, `frontend/src/components/TemplateCustomizer/TemplateCustomizer.tsx:192,306`, `frontend/src/components/SetFilterCustomizer/SetFilterCustomizer.tsx:91`
- Test: `frontend/src/__tests__/theme.test.ts`

**Interfaces:**
- Produces: tokens usable as Tailwind colours: `mtg-accent-text`, `mtg-selected`, `mtg-selected-hover`, `mtg-nav`. `mtg-nav-from` and `mtg-nav-to` no longer exist.

- [ ] **Step 1: Write the failing contrast test**

Append to `theme.test.ts`:

```ts
type Rgb = [number, number, number]

/** The `--mtg-*` colours a rule sets. */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`)
  const block = css.slice(start, css.indexOf('\n}', start))
  return Object.fromEntries(
    [...block.matchAll(/--mtg-([\w-]+): (#[0-9a-f]{6}|rgba\([^)]*\));/g)].map(m => [m[1], m[2]])
  )
}

/** A colour as it looks painted over `under`. */
function paint(color: string, under: Rgb): Rgb {
  if (color.startsWith('#')) {
    return [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)) as Rgb
  }
  const [r, g, b, alpha] = color.match(/[\d.]+/g)!.map(Number)
  return [r, g, b].map((c, i) => c * alpha + under[i] * (1 - alpha)) as Rgb
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map(c => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

const light = tokens(':root')
// The dark theme inherits what it doesn't set.
const THEMES = { light, dark: { ...light, ...tokens('.dark') } }
const SURFACES = ['bg', 'card-bg', 'section-bg', 'input-bg']
const TEXTS = ['text', 'text-muted', 'accent-text', 'danger', 'warning']

describe.each(Object.entries(THEMES))('%s theme contrast', (_, theme) => {
  const card = paint(theme['card-bg'], [0, 0, 0])

  it.each(SURFACES.flatMap(surface => TEXTS.map(text => [text, surface])))(
    '%s on %s',
    (text, surface) => {
      const under = paint(theme[surface], [0, 0, 0])
      expect(contrast(paint(theme[text], under), under)).toBeGreaterThanOrEqual(4.5)
    }
  )

  it.each(['selected', 'selected-hover'])('text on a row tinted %s', tint => {
    const row = paint(theme[tint], card)
    expect(contrast(paint(theme.text, row), row)).toBeGreaterThanOrEqual(4.5)
  })

  it('accent on the top bar, and text on the accent', () => {
    const accent = paint(theme.accent, card)
    expect(contrast(accent, paint(theme.nav, card))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(paint(theme['on-accent'], accent), accent)).toBeGreaterThanOrEqual(4.5)
  })
})
```

- [ ] **Step 2: Run it to see it fail**

Run: `bunx vitest run src/__tests__/theme.test.ts`
Expected: FAIL on `accent-text`, `selected` and `nav`, which don't exist yet.

- [ ] **Step 3: Change the tokens**

In `@theme`, replace the two `--color-mtg-nav-*` lines with:

```css
  --color-mtg-accent-text: var(--mtg-accent-text);
  --color-mtg-selected: var(--mtg-selected);
  --color-mtg-selected-hover: var(--mtg-selected-hover);
  --color-mtg-nav: var(--mtg-nav);
```

In `:root`, set these values (replacing `--mtg-nav-from` and `--mtg-nav-to`); leave tokens not listed as they are:

```css
  --mtg-bg: #f5f4f0;
  --mtg-card-bg: #ffffff;
  --mtg-text: #201e1a;
  --mtg-text-muted: #696459;
  --mtg-border: #dedad0;
  --mtg-accent: #d4af37;
  --mtg-accent-hover: #c4a030;
  /* Gold for text, icons and focus rings on a page or card, where the accent is too pale. */
  --mtg-accent-text: #7a5b0c;
  /* A ticked row. */
  --mtg-selected: rgba(212, 175, 55, 0.15);
  --mtg-selected-hover: rgba(212, 175, 55, 0.25);
  --mtg-nav: #1a1c38;
  --mtg-section-bg: #faf9f6;
  --mtg-section-header-bg: #efede6;
  --mtg-input-bg: #ffffff;
  --mtg-hover-bg: rgba(60, 45, 10, 0.05);
  --mtg-on-accent: #1b1808;
  --mtg-switch-off: #6b6659;
```

Keep the existing comment above `--mtg-on-accent`. In `.dark`:

```css
  --mtg-bg: #13141b;
  --mtg-card-bg: #1b1d27;
  --mtg-text: #ebe8e0;
  --mtg-text-muted: #a6a295;
  --mtg-border: #343745;
  --mtg-accent: #d4af37;
  --mtg-accent-hover: #e5c04a;
  --mtg-accent-text: #e0bd4e;
  --mtg-selected: rgba(212, 175, 55, 0.14);
  --mtg-selected-hover: rgba(212, 175, 55, 0.22);
  --mtg-nav: #0c0d18;
  --mtg-section-bg: #21232e;
  --mtg-section-header-bg: #2a2d3a;
  --mtg-input-bg: #13141b;
  --mtg-hover-bg: rgba(255, 255, 255, 0.06);
  --mtg-switch-off: #4b5060;
```

In `--mtg-select-arrow`, change the stroke `%236c757d` to `%23696459` (light) and `%239e9e9e` to `%23a6a295` (dark).

- [ ] **Step 4: Move the surfaces**

- `.card` becomes `@apply rounded-xl border border-mtg-border bg-mtg-card-bg p-4;`
- The Template and Filters panels (`disclosure disclosure-enter bg-mtg-card-bg ...`, one in each customizer): `bg-mtg-card-bg` to `bg-mtg-section-bg`, so that cards stand out on them.
- The "Overwrite" prompt in `TemplateCustomizer.tsx` (now on a card): `bg-mtg-card-bg` to `bg-mtg-section-bg`.
- In both `Header.tsx` and `index.html`, the nav's `bg-gradient-to-r from-mtg-nav-from to-mtg-nav-to` becomes `bg-mtg-nav`.
- `index.html`: `theme-color` becomes `#1a1c38`.
- `public/404.html`: `background: linear-gradient(to right, #1a1a2e, #16213e);` becomes `background: #1a1c38;`

- [ ] **Step 5: Run the tests**

Run: `bunx vitest run src/__tests__ && ! grep -rn 'nav-from\|nav-to' src index.html`
Expected: PASS and no matches.

- [ ] **Step 6: Commit**

```bash
git add src/index.css src/__tests__/theme.test.ts index.html public/404.html \
  src/components/Layout/Header.tsx src/components/TemplateCustomizer/TemplateCustomizer.tsx \
  src/components/SetFilterCustomizer/SetFilterCustomizer.tsx
git commit -m "feat: warm up the colours and flatten the top bar"
```

### Task 3: Buttons, links and focus rings

**Files:**
- Modify: `frontend/src/index.css`, `frontend/src/components/Layout/NavButton.tsx`, `frontend/src/components/TemplateCustomizer/{TemplateCustomizer,SettingsCard,ToggleSwitch}.tsx`, `frontend/src/components/SetItem/SetItem.tsx:89`, `frontend/src/components/AccordionGroup/AccordionGroup.tsx:37`, `frontend/CLAUDE.md`

**Interfaces:**
- Consumes: `mtg-accent-text` (Task 2).
- Produces: class `btn-quiet`, used in Task 6. `mtg-action` tokens no longer exist.

These are class changes with no logic, so the existing tests, the build and the look in Task 4 cover them.

- [ ] **Step 1: Change the shared classes**

In `src/index.css`:

- `.btn`: `rounded` to `rounded-lg`; both `ring-mtg-accent` to `ring-mtg-accent-text`.
- `.field`: `focus:ring-mtg-accent` to `focus:ring-mtg-accent-text`.
- `.checkbox`: `focus-visible:ring-mtg-accent` to `focus-visible:ring-mtg-accent-text`.
- `.link`: `text-mtg-accent` to `text-mtg-accent-text`.

Replace `.btn-action` and `.btn-nav`, and add `.btn-quiet` after `.btn-ghost`:

```css
  /* The app's one main action, in the top bar: making the PDF. */
  .btn-action {
    @apply border-transparent bg-mtg-accent font-semibold text-mtg-on-accent hover:bg-mtg-accent-hover;
    /* Greyed out rather than faded: half-transparent gold on navy turns muddy. */
    @apply disabled:bg-white/10 disabled:text-white/60 disabled:opacity-100;
    /* A gold ring would vanish against the button. */
    @apply focus-visible:ring-white;
  }
```

```css
  /* Text only, for an action repeated on every group. */
  .btn-quiet {
    @apply border-transparent font-medium text-mtg-accent-text;
  }
  /* In the top bar, which is dark in both themes. */
  .btn-nav {
    @apply border-transparent font-medium text-white/85 hover:bg-white/10 hover:text-white;
    @apply aria-expanded:bg-white/15 aria-expanded:text-white;
    @apply focus-visible:ring-mtg-accent;
  }
```

Delete `--color-mtg-action`, `--color-mtg-action-hover`, `--mtg-action` and `--mtg-action-hover`.

- [ ] **Step 2: Change the call sites**

`NavButton.tsx`, the badge (and its prop comment: "Small accent text after the label"):

```tsx
        <span className="text-mtg-accent text-xs shrink-0 max-w-32 truncate pointer-events-none">
```

`TemplateCustomizer.tsx`: Save's `btn btn-primary shrink-0` becomes `btn shrink-0`; Fullscreen's `btn btn-primary hidden lg:flex` becomes `btn hidden lg:flex`. Overwrite keeps `btn-primary`.

`text-mtg-accent` becomes `text-mtg-accent-text` in `SettingsCard.tsx`, on the Page Preview icon in `TemplateCustomizer.tsx`, and on the edited-name tag in `SetItem.tsx`. `ring-mtg-accent` becomes `ring-mtg-accent-text` in `ToggleSwitch.tsx` and `AccordionGroup.tsx`. The brand in the bar keeps `text-mtg-accent`.

- [ ] **Step 3: Update `frontend/CLAUDE.md`, Styling**

Change the button list to: ``Buttons (and labels or links that look like one) are `btn`, plus `btn-primary` (confirms a dialog or prompt, or marks the chosen option), `btn-action` (PDF, the one main action), `btn-danger` (starts a delete), `btn-danger-solid` (confirms it), `btn-ghost` (a bare icon), `btn-quiet` (bare text) or `btn-nav` (top bar).``

After "`modal-title`" in the class list add "`group-title`". After the sentence on `mtg-*` tokens add: ``Gold text, icons and focus rings on a page or card use `mtg-accent-text`; plain `mtg-accent` is only for fills and the top bar, as it is too pale on white. Headings use `font-heading`, a subset of the font Classic prints set names in, so a heading may hold only basic Latin characters. `src/__tests__/theme.test.ts` checks text contrast.``

- [ ] **Step 4: Check**

Run: `! grep -rn 'mtg-action' src && bun run lint && bun run format:check && bun run build && bunx vitest run`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/index.css src/components/Layout/NavButton.tsx src/components/TemplateCustomizer \
  src/components/SetItem/SetItem.tsx src/components/AccordionGroup/AccordionGroup.tsx CLAUDE.md
git commit -m "feat: make gold the one action colour"
```

### Task 4: Look at it, then PR 1

- [ ] **Step 1: Write the screenshot script**

Save as `shots.mjs` in the scratchpad directory, not the repo. It shows the built app with real data and never contacts the API from the page.

```js
// node shots.mjs <frontend dir> <output dir>; needs `bunx vite preview --port 4174` running there
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
const [frontend, out] = process.argv.slice(2)
const { chromium } = createRequire(`${frontend}/package.json`)('@playwright/test')
mkdirSync(out, { recursive: true })
const API = 'https://mtg-labels.fly.dev'
const paths = ['/api/sets', '/api/set-icons?v=2', '/api/card-types']
const data = Object.fromEntries(
  await Promise.all(paths.map(async p => [p, await (await fetch(API + p)).text()]))
)
const browser = await chromium.launch()
const SIZES = { desktop: [1280, 850], narrow: [1024, 800], phone: [390, 844] }
await Promise.all(
  ['light', 'dark'].flatMap(colorScheme =>
    Object.entries(SIZES).map(async ([size, [width, height]]) => {
      const context = await browser.newContext({ colorScheme, viewport: { width, height } })
      const page = await context.newPage()
      page.on('pageerror', e => console.log('PAGE ERROR', size, e.message))
      await page.route(url => url.pathname.startsWith('/api/'), route => {
        const { pathname, search } = new URL(route.request().url())
        return route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          contentType: 'application/json',
          body: data[pathname + search] ?? '{}',
        })
      })
      const shot = name => page.screenshot({ path: `${out}/${colorScheme}-${size}-${name}.png` })
      const click = async name => {
        await page.getByRole('button', { name }).locator('visible=true').first().click()
        await page.waitForTimeout(500)
      }
      await page.goto('http://localhost:4174/')
      await page.getByRole('button', { name: 'Expansion', exact: true }).waitFor()
      await page.waitForTimeout(500)
      await shot('folded')
      await click(/^Expansion$/)
      for (const i of [0, 1, 4]) await page.getByRole('checkbox').nth(i).check()
      await shot('ticked')
      const bar = await page.locator('nav').first().boundingBox()
      const wide = await page.evaluate(() => document.documentElement.scrollWidth)
      console.log(colorScheme, size, 'bar height', bar.height, 'page width', wide, 'of', width)
      await click('Types')
      await shot('types')
      await click('Matrix')
      await shot('matrix')
      await click('Sets')
      if (size === 'desktop') {
        await click(/^Feedback/)
        await shot('feedback')
        await page.keyboard.press('Escape')
        await click(/^Filters/)
        await shot('filters')
        await click(/^Filters/)
        await click(/^Template/)
        await page.waitForTimeout(1000)
        await shot('template')
        await click('Fullscreen')
        await shot('fullscreen')
        await page.keyboard.press('Escape')
        await page.getByRole('button', { name: /^(Edit|Customi[sz]e)/ }).first().click()
        await page.waitForTimeout(1500)
        await shot('editor')
      }
    })
  )
)
await browser.close()
```

- [ ] **Step 2: Run it and look at every picture**

Run `bun run build`, start `bunx vite preview --port 4174 --strictPort` in the background, then `node <scratchpad>/shots.mjs "$PWD" <scratchpad>/pr1`. Stop the preview afterwards.

Expected: no page errors; page width equals the viewport; the bar has the same height at 1024 and 1280 (it didn't wrap). In the pictures: headings in Garamond, cards visible on panels, no blue button, the label canvas and previews unchanged, all text readable. The donate dialog only opens after a PDF; check that `DonateModal.tsx` uses only shared classes.

- [ ] **Step 3: Run what CI runs**

Run these at the same time: `bun run lint`; `bun run format:check`; `bun run test:coverage`; `bun run test:e2e`; and, from the repo root, `uv run --project backend ruff check backend && uv run --project backend ruff format --check backend`.
Expected: all pass.

- [ ] **Step 4: Confirm nothing that prints has changed**

Run: `git diff --stat origin/main -- ../backend/src src/utils src/api src/data src/assets/fonts src/components/LabelRender`
Expected: no output.

- [ ] **Step 5: Push and open the PR, once the user agrees**

Title: `feat: refresh the app's colours, headings and buttons`. The user merges it, or says to.

---

# PR 2: groups and rows

Start once PR 1 is merged: `git fetch origin && git switch -c feat/visual-refresh-lists --no-track origin/main`.

### Task 5: Toolbar

**Files:**
- Modify: `frontend/src/components/ListToolbar/ListToolbar.tsx`, `frontend/src/components/ViewToggle/ViewToggle.tsx`, `frontend/src/index.css`, `frontend/CLAUDE.md`
- Test: `frontend/src/__tests__/integration/app.test.tsx`, `frontend/e2e/labels.spec.ts`

**Interfaces:**
- Consumes: `mtg-selected` (Task 2).
- Produces: class `tab`; the copy "N labels on N pages", "Select all", "Deselect all".

- [ ] **Step 1: Change the tests to the new copy**

```bash
perl -pi -e 's{(\d+ labels?) / (\d+ pages?)}{$1 on $2}g; s/(Des|S)elect All/$1elect all/g' \
  src/__tests__/integration/app.test.tsx e2e/labels.spec.ts
```

In `app.test.tsx`, change the counter helper. `getByText` sees only an element's own text, and the numbers now sit in their own elements:

```ts
const counter = () => screen.getByText(/^labels? on pages?/)
```

- [ ] **Step 2: Run to see them fail**

Run: `bunx vitest run src/__tests__/integration/app.test.tsx`
Expected: FAIL, unable to find `Select all`.

- [ ] **Step 3: Implement**

In `ListToolbar.tsx`, replace `plural` and the counter, and change the button text to `'Deselect all' : 'Select all'` (also in the two comments):

```tsx
/** "5 labels", with the number standing out. */
function Count({ n, noun }: { n: number; noun: string }) {
  return (
    <>
      <strong className="text-base font-semibold tabular-nums text-mtg-text">{n}</strong>{' '}
      {n === 1 ? noun : `${noun}s`}
    </>
  )
}
```

```tsx
        <span className="text-sm text-mtg-text-muted">
          <Count n={labelCount} noun="label" /> on <Count n={pageCount} noun="page" />
          {matches && <span className="ml-2">({matches} found)</span>}
        </span>
```

Add to `index.css` after `.btn-nav`:

```css
  /* One choice of a segmented switch; the chosen one is `aria-pressed`. */
  .tab {
    @apply flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-mtg-text-muted transition-colors;
    @apply hover:text-mtg-text aria-pressed:bg-mtg-selected aria-pressed:font-semibold aria-pressed:text-mtg-text;
    @apply focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent-text;
  }
```

In `ViewToggle.tsx`, the button's `className={...}` becomes `className="tab"`. In `CLAUDE.md`'s class list, add "`tab` (one choice of a segmented switch)".

- [ ] **Step 4: Run the tests**

Run: `bunx vitest run src/__tests__/integration/app.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/ListToolbar src/components/ViewToggle src/index.css CLAUDE.md \
  src/__tests__/integration/app.test.tsx e2e/labels.spec.ts
git commit -m "feat: make the label count and the chosen tab stand out"
```

### Task 6: Group headers

**Files:**
- Create: `frontend/src/utils/groupSymbols.ts`
- Modify: `frontend/src/components/AccordionGroup/AccordionGroup.tsx`, `frontend/src/components/GroupedChecklist/GroupedChecklist.tsx`, `frontend/src/components/SetList/SetList.tsx`, `frontend/src/components/LoadingSkeleton.tsx`
- Test: `frontend/src/utils/__tests__/groupSymbols.test.ts`, `frontend/src/components/AccordionGroup/AccordionGroup.test.tsx`, `frontend/src/components/SetList/SetList.test.tsx`

**Interfaces:**
- Consumes: classes `group-title` (Task 1), `btn-quiet` (Task 3); `SetIconsMap` from `src/hooks/useSetIcons.ts`.
- Produces: `groupSymbols(sets: readonly { id: string }[], icons: SetIconsMap | undefined): string[]`; `AccordionGroup` props `count?: { selected: number; total: number }` (replaces `isGroupSelected`) and `symbols?: readonly string[]`; `GroupedChecklist` prop `groupSymbols?: (items: T[]) => readonly string[]`.

- [ ] **Step 1: Write the failing tests**

Create `src/utils/__tests__/groupSymbols.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { groupSymbols } from '../groupSymbols'

const sets = (...ids: string[]) => ids.map(id => ({ id }))

describe('groupSymbols', () => {
  it('shows a symbol that several sets share once', () => {
    const icons = { a: 'data:1', b: 'data:1', c: 'data:2' }
    expect(groupSymbols(sets('a', 'b', 'c'), icons)).toEqual(['data:1', 'data:2'])
  })

  it('skips sets without a symbol', () => {
    expect(groupSymbols(sets('a', 'b'), { b: 'data:2' })).toEqual(['data:2'])
  })

  it('stops at six', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    const icons = Object.fromEntries(ids.map(id => [id, `data:${id}`]))
    expect(groupSymbols(sets(...ids), icons)).toEqual(ids.slice(0, 6).map(id => `data:${id}`))
  })

  it('is empty while the icons load', () => {
    expect(groupSymbols(sets('a'), undefined)).toEqual([])
  })
})
```

Add to `AccordionGroup.test.tsx`, inside the `describe`:

```tsx
  describe('header', () => {
    const renderGroup = (props: Partial<ComponentProps<typeof AccordionGroup>>) =>
      render(
        <AccordionGroup title="Box Set" isOpen={false} onToggle={vi.fn()} {...props}>
          <div>Content</div>
        </AccordionGroup>
      )
    const toggle = () => screen.getByRole('button', { name: 'Box Set' })

    it('is named by its title and described by its size', () => {
      renderGroup({ count: { selected: 0, total: 21 } })
      expect(toggle()).toHaveAccessibleDescription('21')
    })

    it('says how many are ticked', () => {
      renderGroup({ count: { selected: 4, total: 21 } })
      expect(toggle()).toHaveAccessibleDescription('4 of 21')
    })

    it('offers to deselect only a group that is all ticked', () => {
      const onSelectGroup = vi.fn()
      const { unmount } = renderGroup({ onSelectGroup, count: { selected: 20, total: 21 } })
      expect(screen.getByRole('button', { name: 'Select group' })).toBeInTheDocument()
      unmount()

      renderGroup({ onSelectGroup, count: { selected: 21, total: 21 } })
      expect(screen.getByRole('button', { name: 'Deselect group' })).toBeInTheDocument()
    })

    it('shows symbols, as decoration, only while folded', () => {
      const symbols = ['data:image/svg+xml,a', 'data:image/svg+xml,b']
      const { container, unmount } = renderGroup({ symbols })
      expect(container.querySelectorAll('img')).toHaveLength(2)
      expect(screen.queryByRole('img')).not.toBeInTheDocument()
      unmount()

      expect(renderGroup({ symbols, isOpen: true }).container.querySelector('img')).toBeNull()
    })
  })
```

with `import type { ComponentProps } from 'react'` at the top. Add to `SetList.test.tsx`:

```tsx
  it("shows a folded group's size, ticked sets and symbols", () => {
    const { container } = render(
      <SetList
        groupedSets={{ expansion: mockSets }}
        selectedSetIds={['set-2']}
        quantities={{}}
        useCustomQuantity={false}
        onToggleSet={vi.fn()}
        onQuantityChange={vi.fn()}
        setIconsMap={{ 'set-1': 'data:image/svg+xml,a', 'set-2': 'data:image/svg+xml,a' }}
        setNames={{}}
        onRenameSet={vi.fn()}
        onResetSetName={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Expansion' })).toHaveAccessibleDescription('1 of 2')
    expect(container.querySelectorAll('img')).toHaveLength(1)
  })
```

- [ ] **Step 2: Run to see them fail**

Run: `bunx vitest run src/utils/__tests__/groupSymbols.test.ts src/components/AccordionGroup src/components/SetList`
Expected: FAIL: `../groupSymbols` doesn't exist, and no descriptions.

- [ ] **Step 3: Write the helper**

`src/utils/groupSymbols.ts`:

```ts
import type { SetIconsMap } from '../hooks/useSetIcons'

const MAX_SYMBOLS = 6

/**
 * The first few different set symbols of a group. Sets without one are skipped, rather than
 * fetched from Scryfall: these are decoration.
 */
export function groupSymbols(
  sets: readonly { id: string }[],
  icons: SetIconsMap | undefined
): string[] {
  const symbols = new Set<string>()
  if (icons) {
    for (const { id } of sets) {
      const symbol = icons[id]
      if (symbol) symbols.add(symbol)
      if (symbols.size === MAX_SYMBOLS) break
    }
  }
  return [...symbols]
}
```

- [ ] **Step 4: Rewrite the group header**

In `AccordionGroup.tsx`, import `useId` too, replace the `isGroupSelected` prop with these, and update the parameters to match:

```tsx
  /** How many of its items are ticked, and how many it lists. */
  count?: { selected: number; total: number }
  /** Images shown while it is folded, as decoration. */
  symbols?: readonly string[]
```

Add `const labelId = useId()` beside the other ids (a group's name can hold spaces, which `aria-labelledby` would split), and replace the outer `div` and heading row:

```tsx
    <div className="card overflow-hidden p-0">
      {/* Heading row: toggle button + Select group */}
      <div id={headingId} className="flex items-center">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-h-13 min-w-0 flex-1 cursor-pointer items-center gap-3 border-0 bg-transparent py-2 pr-2 pl-4 text-mtg-text hover:bg-mtg-hover-bg focus:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent-text focus-visible:ring-inset"
          aria-expanded={isOpen}
          aria-controls={collapseId}
          // Its name is the title alone; the count comes after it, as a description.
          aria-labelledby={`${labelId}-title`}
          aria-describedby={count && `${labelId}-count`}
        >
          <ChevronIcon open={isOpen} size={14} className="shrink-0 text-mtg-text-muted" />
          <span id={`${labelId}-title`} className="group-title truncate">
            {title}
          </span>
          {count && (
            <span
              id={`${labelId}-count`}
              className={`shrink-0 text-sm tabular-nums ${
                count.selected > 0 ? 'font-semibold text-mtg-accent-text' : 'text-mtg-text-muted'
              }`}
            >
              {count.selected > 0 ? `${count.selected} of ${count.total}` : count.total}
            </span>
          )}
          {!isOpen && symbols && (
            <span
              className="ml-auto hidden shrink-0 items-center gap-3 pr-2 opacity-60 sm:flex"
              aria-hidden="true"
            >
              {symbols.map(src => (
                <img key={src} src={src} alt="" width={22} height={22} className="set-icon size-5.5" />
              ))}
            </span>
          )}
        </button>

        {onSelectGroup && (
          <button type="button" onClick={onSelectGroup} className="btn btn-quiet mr-2 shrink-0">
            {count && count.selected === count.total ? 'Deselect group' : 'Select group'}
          </button>
        )}
      </div>
```

The collapsible content below keeps its markup, except `px-4 py-2 bg-mtg-card-bg border-t border-mtg-border` becomes `p-2 border-t border-mtg-border`.

In `GroupedChecklist.tsx`, add the prop and pass both on (and "Select group" in the doc comment):

```tsx
  /** Images for a folded group's heading, from its items. */
  groupSymbols?: (items: T[]) => readonly string[]
```

```tsx
              count={{ selected: ids.filter(id => selected.has(id)).length, total: ids.length }}
              symbols={groupSymbols?.(items)}
```

removing the `isGroupSelected` line. In `SetList.tsx`, import the helper and add to `GroupedChecklist`:

```tsx
      groupSymbols={sets => groupSymbols(sets, setIconsMap)}
```

`TypeList` passes nothing, so the Types tab has counts but no symbols.

- [ ] **Step 5: Match the loading skeleton**

In `LoadingSkeleton.tsx`: the group `border border-mtg-border rounded-lg overflow-hidden` becomes `card overflow-hidden p-0`; the heading `px-4 py-3 bg-mtg-section-bg` becomes `flex min-h-13 items-center px-4`; the body `px-4 py-2 bg-mtg-card-bg border-t border-mtg-border` becomes `p-2 border-t border-mtg-border`; a row's `px-1 py-1` becomes `min-h-9 px-2 py-1`, and its symbol's `w-5 h-5` becomes `size-5.5`.

- [ ] **Step 6: Run the tests**

Run: `bunx vitest run src/utils/__tests__/groupSymbols.test.ts src/components src/__tests__/integration`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/utils/groupSymbols.ts src/utils/__tests__/groupSymbols.test.ts \
  src/components/AccordionGroup src/components/GroupedChecklist/GroupedChecklist.tsx \
  src/components/SetList src/components/LoadingSkeleton.tsx
git commit -m "feat: show counts and set symbols on groups"
```

### Task 7: Rows

**Files:**
- Modify: `frontend/src/index.css`, `frontend/src/components/GroupedChecklist/{CheckRow,ChecklistItem}.tsx`, `frontend/src/components/SetItem/SetItem.tsx`, `frontend/CLAUDE.md`
- Test: `frontend/src/components/SetItem/SetItem.test.tsx`, `frontend/src/components/SetFilterCustomizer/__tests__/SetFilterCustomizer.test.tsx`

**Interfaces:**
- Consumes: `mtg-selected`, `mtg-selected-hover` (Task 2).
- Produces: `CheckRow` prop `highlighted?: boolean`; classes `check-row`, `check-row-selected`, `check-row-action`.

- [ ] **Step 1: Write the failing tests**

Add to `SetItem.test.tsx`, inside the `describe`:

```tsx
  it.each([true, false])('tints the row only while it is ticked (%s)', isSelected => {
    renderItem({ isSelected })
    const row = screen.getByRole('checkbox').closest('.check-row')
    expect(row).toBeInTheDocument()
    expect(row!.classList.contains('check-row-selected')).toBe(isSelected)
  })

  it('dims the pencil but not the reset button', () => {
    renderItem({ isEdited: true })
    expect(screen.getByRole('button', { name: /^Rename/ })).toHaveClass('check-row-action')
    expect(screen.getByRole('button', { name: /^Reset/ })).not.toHaveClass('check-row-action')
  })
```

Add to `SetFilterCustomizer.test.tsx`, inside its `describe`:

```tsx
  it('does not tint ticked rows, as most are ticked by default', () => {
    render(<SetFilterCustomizer {...makeProps()} />)
    const ticked = screen.getAllByRole<HTMLInputElement>('checkbox').filter(box => box.checked)
    expect(ticked.length).toBeGreaterThan(0)
    for (const box of ticked) {
      expect(box.closest('.check-row')).not.toHaveClass('check-row-selected')
    }
  })
```

- [ ] **Step 2: Run to see them fail**

Run: `bunx vitest run src/components/SetItem src/components/SetFilterCustomizer`
Expected: FAIL: no element has the `check-row` class.

- [ ] **Step 3: Add the classes**

In `index.css`, after `.checkbox`:

```css
  /* A checkbox and its label in a list, tinted while ticked where that says something. */
  .check-row {
    @apply flex items-center rounded-lg px-2 py-1 transition-colors hover:bg-mtg-hover-bg;
  }
  .check-row-selected {
    @apply bg-mtg-selected font-medium hover:bg-mtg-selected-hover;
  }
  /* A button repeated on every row: faint until it is wanted. Always plain to see on touch. */
  @media (hover: hover) {
    .check-row:not(:hover) .check-row-action:not(:focus-visible) {
      opacity: 0.4;
    }
  }
```

- [ ] **Step 4: Use them**

`CheckRow.tsx`: add the prop (default `false`) and use it on the outer `div`; the checkbox's `mr-2` becomes `mr-2.5`:

```tsx
  /** Tints the row while it is ticked. */
  highlighted?: boolean
```

```tsx
    <div className={`check-row ${highlighted && checked ? 'check-row-selected' : ''}`}>
```

`ChecklistItem.tsx`: pass `highlighted` to `CheckRow`. `SetItem.tsx`: the symbol gets `width={22} height={22}` and `className="set-icon size-5.5 mr-2.5 shrink-0"`; the pencil's class becomes `btn btn-ghost check-row-action size-7 shrink-0 px-0`.

In `CLAUDE.md`, replace "`CheckRow` a checkbox in a list" with "`CheckRow` a checkbox in a list (`check-row`; `highlighted` tints it while ticked, and `check-row-action` keeps a repeated button faint until hover)".

- [ ] **Step 5: Run the tests**

Run: `bunx vitest run src/components src/__tests__`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/index.css src/components/GroupedChecklist src/components/SetItem CLAUDE.md \
  src/components/SetFilterCustomizer/__tests__/SetFilterCustomizer.test.tsx
git commit -m "feat: tint ticked sets and quiet the rename buttons"
```

### Task 8: Look at it, then PR 2

- [ ] **Step 1: Take and look at the pictures**

Run `bun run build`, start `bunx vite preview --port 4174 --strictPort` in the background, then `node <scratchpad>/shots.mjs "$PWD" <scratchpad>/pr2` (the script from Task 4). Stop the preview afterwards.

Expected: no page errors, no sideways scroll, the bar on one line at 1024. Compare with the mockup linked in the spec: counts and six different symbols on folded groups, no symbols on the phone or in Types, tinted ticked rows, faint pencils on desktop.

- [ ] **Step 2: Check the pencil on touch and by keyboard**

In a Playwright page with `{ hasTouch: true, isMobile: true }`, the pencil's computed `opacity` is `1`. On desktop it is `0.4`, and `1` after tabbing to it.

- [ ] **Step 3: Run what CI runs**

Run these at the same time: `bun run lint`; `bun run format:check`; `bun run test:coverage`; `bun run test:e2e`.
Expected: all pass.

- [ ] **Step 4: Confirm nothing that prints has changed**

Run: `git diff --stat origin/main -- ../backend/src src/api src/data src/utils/printJob.ts src/utils/layoutEngine src/components/LabelRender`
Expected: no output.

- [ ] **Step 5: Push and open the PR, once the user agrees**

Title: `feat: show counts, symbols and selection in the set list`. The user merges it, or says to.
