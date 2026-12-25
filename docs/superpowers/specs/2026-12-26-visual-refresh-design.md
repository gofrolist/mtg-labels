# Visual refresh: design

Approved 2026-12-26, from a clickable mockup: https://claude.ai/artifact/UyMCsyKB7dVpcwf7yXAwCL (private to the owner).

## Goal

Give the app a look of its own, tied to Magic and to the labels it prints, without making regular
users relearn it. Today the first screen is a column of identical grey bars, a ticked set differs
only by its checkbox, gold and blue compete as the main colour, and every row carries a pencil.

## Out of scope

- Layout, behaviour, stored data, the API, and anything in the PDF.
- The label canvas and the label and page previews: they stand for paper and stay as they are.
- A page preview beside the set list. It may come later as its own feature.
- New dependencies.

The mockup shows only some of the Template panel. The real panel keeps every card and switch.

## Part 1: colours, font and shared classes

### Colours

Existing tokens in `src/index.css` get new values:

| Token | Light | Dark |
| --- | --- | --- |
| `--mtg-bg` | `#f5f4f0` | `#13141b` |
| `--mtg-card-bg` | `#ffffff` | `#1b1d27` |
| `--mtg-section-bg` | `#faf9f6` | `#21232e` |
| `--mtg-text` | `#201e1a` | `#ebe8e0` |
| `--mtg-text-muted` | `#696459` | `#a6a295` |
| `--mtg-border` | `#dedad0` | `#343745` |
| `--mtg-on-accent` | `#1b1808` | same |

`--mtg-accent` (`#d4af37`) and its hover shades stay. The other neutral tokens (section header,
input, hover, switch, select arrow) move to the same warm (light) or blue-grey (dark) family.

New tokens:

- `--mtg-accent-text`: gold for text on a page or card. `#7a5b0c` light, `#e0bd4e` dark. The plain
  accent has only 2.1:1 on white, so it is not used for text or meaningful icons there.
- `--mtg-selected` and `--mtg-selected-hover`: the tint of a ticked row. The accent at 15% and 25%
  in light, 14% and 22% in dark.
- `--mtg-nav`: the top bar, `#1a1c38` light and `#0c0d18` dark. It replaces `--mtg-nav-from` and
  `--mtg-nav-to`, as the bar becomes a flat colour. `theme-color` in `index.html` follows it.

`--mtg-action` and its hover are removed with the blue button.

Text must reach 4.5:1 on every surface it sits on. The pairs above were calculated and pass.

### Font

Headings use EB Garamond Bold, which Classic prints set names in. Body text and controls stay in
the system font.

The full WOFF2 is 172 KB, too much for the first screen. `backend/scripts/web_fonts.py`
(`bun run layout:sync`) also writes a heading subset: Basic Latin plus the punctuation the app's
headings use. It is declared as its own family, `EBGaramondHeading`, with Georgia and serif as
fallbacks, `font-display: swap`, and a preload in `index.html`. Label previews keep using the full
file, whose metrics must match the PDF. Target size: under 40 KB.

A theme token, `--font-heading`, names the family. It is applied by `card-title`, `modal-title`,
a new `group-title`, and the brand, and to the About heading in `index.html`.

### Shared classes

Colours stay in these classes and tokens; call sites add layout only.

- `btn`: 8px corners.
- `btn-action` becomes the gold button. PDF uses it, and stays readable when disabled on navy.
- `btn-primary`: keeps its gold look, for the one confirming action of a dialog or prompt (Send, Done,
  Overwrite) and for the chosen option in a row of options. Save and Fullscreen in the Template
  panel become plain `btn`, since PDF is the main action on that screen.
- `btn-nav`: no border or fill until hover, focus or `aria-expanded="true"`. The template name
  beside its button becomes plain gold text, not a filled badge.
- `btn-quiet` (new): a text button in `--mtg-accent-text`, for Select Group.
- `card`: 12px corners, on `--mtg-card-bg`.
- `card-title`: the heading font, slightly larger. Card icons use `--mtg-accent-text`.
- `link`: `--mtg-accent-text`.
- The Sets/Types/Matrix switch marks the chosen tab with the selected tint and heavier text.

`index.html` repeats the bar and brand as static HTML, so it changes with `Header.tsx`.

## Part 2: groups and rows

### Group header (`AccordionGroup`, `GroupedChecklist`)

From left to right: chevron, title, count, symbols, Select group.

- The count is the group's size ("120"), or "4 of 120" in `--mtg-accent-text` once some are ticked.
  During a search it counts the sets shown, which are also what Select group acts on.
- A folded group in the Sets tab shows the first six different symbols of its sets. They are
  decoration: hidden from screen readers, and hidden below 640px. While icons load the space is
  empty; it must not shift the row. Missing symbols are skipped, with no request to Scryfall.
- The Types tab has the count but no symbols. Groups take the symbols as an optional prop, so
  `GroupedChecklist` stays unaware of sets.
- The toggle button's accessible name stays the group's title; the count is its description.
  Existing tests and screen reader users find groups by that name.

### Rows (`CheckRow`, `ChecklistItem`, `SetItem`)

- A ticked row in the Sets and Types tabs gets the selected tint and medium-weight text. Checkbox
  rows elsewhere, such as in the Filters panel, don't: most of them are ticked by default.
- More room between checkbox, symbol and name. Symbols go from 20px to 22px.
- On devices with hover, the pencil is faint until the row is hovered or the pencil has keyboard
  focus. On touch it is always fully visible. The reset button and the edited-name tag are never faint.

### Toolbar (`ListToolbar`)

"5 labels on 1 page", with the numbers larger and in the main text colour. Buttons use sentence
case: "Select all", "Select group" and their "Deselect" forms.

## Accessibility and motion

Every control keeps its focus ring. On pages and cards the ring changes to `--mtg-accent-text`,
because the plain accent is too pale on white (2.1:1, where 3:1 is needed); in the top bar it stays
the accent. Selection is never shown by colour alone: the checkbox remains. No new motion; the existing reduced-motion rule still applies.

## Testing

- Vitest: count text with none, some and all ticked and during a search; symbols de-duplicated,
  limited to six and absent in Types; group buttons still found by title; the tint only on ticked
  list rows. Existing tests change where the wording does.
- The font sources test covers the new subset.
- Lint, format, type check, build and Playwright as in CI.
- By eye, light and dark, at 1280px and 390px: each tab, the Template and Filters panels, every
  dialog, and the layout editor. The bar must not wrap at 1024px.
- A sample PDF request is unchanged, since no print code is touched.

## Delivery

Two PRs, each from an updated `main`: part 1, then part 2. Both are `feat`, as users see them.
`frontend/CLAUDE.md` (Styling) is updated in the PR that adds or changes a class.
