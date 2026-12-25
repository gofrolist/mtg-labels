# Editable Set Names Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users can rename any set in the browser, and the backend's `ABBREVIATION_MAP` becomes the frontend's default names.

**Architecture:** The frontend owns names: defaults in a constant plus a "CMDR" rule, the user's edits in localStorage. The PDF request carries the names that differ from Scryfall's in a new `set_names` JSON field. The backend puts them on the label items as `short_name`, which `{short_name}` prints.

**Tech Stack:** Python 3.15, FastAPI, ReportLab, pytest; React 19, TypeScript, Tailwind 4, Vitest, Playwright, Bun.

**Spec:** `docs/archive/superpowers/specs/2026-12-23-editable-set-names-design.md`

## Global Constraints

- Set names are at most 64 characters, counted in code points.
- localStorage key: `set-names` (stored as `mtg-label-set-names`); only edits are stored.
- Form field: `set_names`, a JSON object `{setId: name}`, omitted when empty.
- `{name}` is always Scryfall's name; `{short_name}` is the sent name, else Scryfall's cut to 32 characters.
- Only names the user edited are marked, never built-in renames.
- `backend/tests/unit/test_classic_golden.py`'s golden must not change.
- UI uses the classes in `frontend/src/index.css` (`btn`, `btn-ghost`, `field`, `card`, `hint`) and `mtg-*` tokens; call sites add layout only.
- Frontend style: single quotes, no semicolons, 100 columns. Backend: ruff, 100 columns.
- Commit messages end with:
  ```
  Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01LR9BUkKnsZDoCARMjBMTF6
  ```

## File Structure

| File | Role |
|---|---|
| `backend/src/api/form_parsing.py` | `parse_set_names`: validate the new field |
| `backend/src/api/pdf_request.py` | put names on label items |
| `backend/src/label_layouts/fields.py` | `short_name` rule, map removed |
| `frontend/src/constants/setNames.ts` | new: the built-in names |
| `frontend/src/utils/setNames.ts` | new: default, display, cleaned and printed names (pure) |
| `frontend/src/hooks/useSetNames.ts` | new: the user's edits, in localStorage |
| `frontend/src/components/SetItem/SetNameField.tsx` | new: the text field that renames a set |
| `frontend/src/components/SetFilterCustomizer/SetNamesCard.tsx` | new: the Filters panel card |
| `frontend/src/App.tsx` | wiring |

---

### Task 1: Names in the PDF request (backend and its frontend twin)

The backend and `layoutEngine/fields.ts` are held together by fixtures, so they change in one commit.

**Files:**
- Modify: `backend/src/config.py`, `backend/src/api/form_parsing.py`, `backend/src/api/pdf_request.py`, `backend/src/api/routes.py`, `backend/src/label_layouts/fields.py`, `backend/src/label_layouts/export.py`, `backend/src/services/helpers.py`, `backend/src/services/__init__.py`, `backend/CLAUDE.md`
- Modify: `frontend/src/types/labelLayout.ts`, `frontend/src/utils/layoutEngine/fields.ts`, `frontend/src/constants/limits.ts`
- Regenerate: `backend/tests/fixtures/label_layouts/label-fields.json`, `frontend/src/data/label-fields.json`
- Test: create `backend/tests/unit/test_parse_set_names.py`; modify `test_build_label_items.py`, `test_label_fields.py`, `test_helpers.py`, `test_label_export.py`, `test_frontend_contract.py` (all in `backend/tests/unit/`), `backend/tests/integration/test_pdf_generation.py`, `frontend/src/utils/layoutEngine/__tests__/fields.test.ts`

**Interfaces:**
- Produces (Python): `parse_set_names(raw: str | None) -> dict[str, str]`; `build_label_items(..., rarities=None, set_names: dict[str, str] | None = None)`; `truncate_set_name(set_name: str) -> str` (replaces `abbreviate_set_name`); `MAX_SET_NAME_INPUT_LENGTH = 64`.
- Produces (TypeScript): `LabelItem.short_name?: string | null`; `truncateSetName(name: string): string`; `MAX_SET_NAME_INPUT_LENGTH = 64` in `constants/limits.ts`.

- [ ] **Step 1: Save the old map for Task 2's check**

```bash
cd backend && uv run python -c "
import json
from src.config import ABBREVIATION_MAP
print(json.dumps(ABBREVIATION_MAP))" > "$SCRATCH/old-names.json"
```

`$SCRATCH` is the session's scratchpad directory. The app may log to stdout; keep only the JSON line. If the file is lost, `git show main:backend/src/config.py` still has the map.

- [ ] **Step 2: Write the failing backend tests**

`backend/tests/unit/test_parse_set_names.py`:

```python
"""Unit tests for parse_set_names in the PDF generation route."""

import json

import pytest
from fastapi import HTTPException

from src.api.form_parsing import parse_set_names
from src.config import MAX_INPUT_ITEMS, MAX_ITEM_LENGTH, MAX_SET_NAME_INPUT_LENGTH


@pytest.mark.unit
class TestParseSetNames:
    @pytest.mark.parametrize("raw", [None, "", "{}"])
    def test_nothing_sent(self, raw):
        assert parse_set_names(raw) == {}

    def test_reads_names_by_set_id(self):
        assert parse_set_names('{"s1": "CMDR Star Trek", "s2": "Énorme"}') == {
            "s1": "CMDR Star Trek",
            "s2": "Énorme",
        }

    def test_removes_control_characters_and_lone_surrogates(self):
        assert parse_set_names(r'{"s1": " A\u0000B\n\ud800 "}') == {"s1": "AB"}

    def test_accepts_the_longest_name(self):
        name = "é" * MAX_SET_NAME_INPUT_LENGTH
        assert parse_set_names(json.dumps({"s1": name})) == {"s1": name}

    @pytest.mark.parametrize(
        "raw",
        [
            "not json",
            "[" * 100_000,
            '["s1"]',
            '{"s1": 5}',
            '{"s1": null}',
            '{"s1": "  "}',
            json.dumps({"s1": "a" * (MAX_SET_NAME_INPUT_LENGTH + 1)}),
            json.dumps({"i" * (MAX_ITEM_LENGTH + 1): "a"}),
            json.dumps({str(i): "a" for i in range(MAX_INPUT_ITEMS + 1)}),
        ],
        ids=["syntax", "nesting", "list", "number", "null", "blank", "long", "id", "count"],
    )
    def test_rejects(self, raw):
        with pytest.raises(HTTPException) as error:
            parse_set_names(raw)
        assert error.value.status_code == 400
```

Append to `backend/tests/unit/test_build_label_items.py`:

```python
class TestBuildLabelItemsSetNames:
    """Tests for the names the user gave sets."""

    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_names_only_the_sets_sent(self, mock_fetch):
        mock_fetch.return_value = SAMPLE_SETS
        items = build_label_items(
            scryfall_client, "sets", ["s1", "s2"], None, 0, set_names={"s1": "Mine", "x": "Gone"}
        )
        assert [(i["name"], i.get("short_name")) for i in items] == [
            ("Set One", "Mine"),
            ("Set Two", None),
        ]
        assert "short_name" not in SAMPLE_SETS[0]

    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_names_every_divider(self, mock_fetch):
        mock_fetch.return_value = SAMPLE_SETS
        items = build_label_items(
            scryfall_client, "sets", ["s1"], None, 0, ["A", "B"], set_names={"s1": "Mine"}
        )
        assert [i["short_name"] for i in items] == ["Mine", "Mine"]
```

In `backend/tests/unit/test_label_fields.py` replace `test_abbreviated_short_name` with:

```python
    def test_sent_short_name_is_not_cut(self):
        long = "My very own and rather long name for this set"
        values = label_fields({"name": "Final Fantasy Commander", "short_name": long}, "sets")
        assert values["short_name"] == long
        assert values["name"] == "Final Fantasy Commander"

    def test_long_official_name_is_cut(self):
        values = label_fields({"name": "The Extremely Long Fictional Set Name"}, "sets")
        assert values["short_name"] == "The Extremely Long Fictional ..."
```

In `backend/tests/unit/test_helpers.py`: import only `MAX_SET_NAME_LENGTH` from `src.config`; rename `abbreviate_set_name` to `truncate_set_name` everywhere (names of tests too), the class to `TestTruncateSetName`; delete `test_abbreviate_set_name_in_map`.

In `backend/tests/unit/test_label_export.py` replace the `data["abbreviations"]` line with `assert "abbreviations" not in data`.

In `backend/tests/unit/test_frontend_contract.py` import `MAX_SET_NAME_INPUT_LENGTH` and add to `test_frontend_limits_match_the_backend_caps`:

```python
    assert _ts_number(limits, "MAX_SET_NAME_INPUT_LENGTH") == MAX_SET_NAME_INPUT_LENGTH
```

Append to `backend/tests/integration/test_pdf_generation.py` (move the imports to the top of the file):

```python
import json

from pypdf import PdfReader


class TestGeneratePdfSetNames:
    """The set_names form field reaches the printed labels."""

    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_prints_the_sent_name(self, mock_fetch, client, sample_set_data):
        mock_fetch.return_value = sample_set_data
        response = client.post(
            "/generate-pdf",
            data={"set_ids": ["test-set-1"], "set_names": '{"test-set-1": "My Name"}'},
        )
        assert response.status_code == 200
        assert "My Name" in PdfReader(BytesIO(response.content)).pages[0].extract_text()

    def test_rejects_invalid_names(self, client):
        response = client.post("/generate-pdf", data={"set_ids": ["a"], "set_names": "[]"})
        assert response.status_code == 400
        assert "set_names" in response.json()["error"]["detail"]

    @patch("src.api.routes.PDFGenerator")
    @patch("src.api.routes.scryfall_client.fetch_sets")
    def test_accepts_the_largest_request(self, mock_fetch, mock_pdf_gen, client):
        """Every label a renamed set, with the longest names and a large layout."""
        ids = [f"{i:036d}" for i in range(500)]
        mock_fetch.return_value = [{"id": i, "name": "Set", "code": "s"} for i in ids]
        mock_pdf_gen.return_value.generate.return_value = BytesIO(b"%PDF-1.4 fake")
        # Multipart, as the browser sends it.
        fields = [("set_ids", (None, i)) for i in ids]
        fields.append(("set_names", (None, json.dumps({i: "n" * 64 for i in ids}))))
        # Whitespace pads the layout to its limit without changing it.
        layout = _LAYOUT.ljust(MAX_LAYOUT_JSON_LENGTH)
        fields.append(("label_layout", (None, layout)))
        response = client.post("/generate-pdf", files=fields)
        assert response.status_code == 200, response.text
```

(`_LAYOUT` is the module's existing layout JSON string.)

- [ ] **Step 3: Run them and see them fail**

Run: `cd backend && uv run pytest tests/unit tests/integration/test_pdf_generation.py -q`
Expected: import errors for `parse_set_names` and `truncate_set_name`.

- [ ] **Step 4: Implement the backend**

`src/config.py`: delete `ABBREVIATION_MAP` and its `# --- Abbreviation Mapping ---` heading; keep `MAX_SET_NAME_LENGTH` under `# --- Set Names ---` with the comment `# Longer official names are cut on labels; a name the request sends is not.` Change the body limit and add the name limit:

```python
# Maximum accepted request body in bytes (256 KB): /generate-pdf carries up to
# MAX_INPUT_ITEMS set IDs, as many set names, and a label layout.
MAX_REQUEST_BODY_BYTES = int(os.getenv("MAX_REQUEST_BODY_BYTES", str(256 * 1024)))
```

```python
# The longest name a user can give a set.
MAX_SET_NAME_INPUT_LENGTH = int(os.getenv("MAX_SET_NAME_INPUT_LENGTH", "64"))
```

`src/api/form_parsing.py`: add `import unicodedata`, import `MAX_SET_NAME_INPUT_LENGTH`, and:

```python
def parse_set_names(raw: str | None) -> dict[str, str]:
    """Parse the ``set_names`` form value: a JSON object of set ID to printed name.

    Control characters and lone surrogates, which a PDF can't print, are removed.

    Raises:
        HTTPException: 400 if it isn't such an object, or has too many entries,
            an over-length ID, or a blank or over-length name.
    """
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
    except ValueError, RecursionError:
        raise HTTPException(status_code=400, detail="Invalid JSON in set_names field.") from None
    if not isinstance(parsed, dict):
        raise HTTPException(status_code=400, detail="set_names must be a JSON object.")
    validate_id_list(list(parsed), "Set ID", "set names")

    names: dict[str, str] = {}
    for set_id, value in parsed.items():
        if not isinstance(value, str):
            raise HTTPException(status_code=400, detail="Every name in set_names must be text.")
        name = "".join(c for c in value if unicodedata.category(c) not in ("Cc", "Cs")).strip()
        if not name:
            raise HTTPException(status_code=400, detail="A name in set_names is blank.")
        if len(name) > MAX_SET_NAME_INPUT_LENGTH:
            raise HTTPException(
                status_code=400,
                detail=f"Set name too long. Maximum is {MAX_SET_NAME_INPUT_LENGTH} characters.",
            )
        names[set_id] = name
    return names
```

`src/api/pdf_request.py`: add the last parameter `set_names: dict[str, str] | None = None`, add to the docstring "``set_names`` gives sets the name to print as ``short_name``.", and replace `set_dict = sets_by_id[set_id]` with:

```python
        set_dict = sets_by_id[set_id]
        short_name = (set_names or {}).get(set_id)
        if short_name:
            # A new dict: the cached set must keep no user's name.
            set_dict = {**set_dict, "short_name": short_name}
```

`src/api/routes.py`: import `parse_set_names`; add the parameter `set_names: str | None = Form(None),` after `label_layout`; document it (`set_names: JSON object of set ID to the name to print instead of Scryfall's (sets view only)`); after `parsed_rarities = ...` add `parsed_set_names = parse_set_names(set_names)`; pass `parsed_set_names` after `parsed_rarities` to `build_label_items`.

`src/label_layouts/fields.py`: import only `MAX_SET_NAME_LENGTH, RARITIES`; replace `abbreviate_set_name` with:

```python
def truncate_set_name(set_name: str) -> str:
    """The set's official name, cut with an ellipsis if it is too long for a label."""
    if len(set_name) > MAX_SET_NAME_LENGTH:
        return set_name[: MAX_SET_NAME_LENGTH - 3] + "..."
    return set_name
```

and in `label_fields`:

```python
    # The name the request gave the set, whole: the layout fits it to the label.
    values["short_name"] = item.get("short_name") or truncate_set_name(name)
```

`src/label_layouts/export.py`: remove the `ABBREVIATION_MAP` import and the `"abbreviations"` entry. In `src/services/helpers.py` and `src/services/__init__.py` rename `abbreviate_set_name` to `truncate_set_name`.

`backend/CLAUDE.md`: replace the ABBREVIATION_MAP line with:

```markdown
- The names printed for sets come from the frontend: `/generate-pdf` takes `set_names`, a JSON object of set id to name, printed as `{short_name}`. Without one, `{short_name}` is Scryfall's name cut to `MAX_SET_NAME_LENGTH`. The default names are in `frontend/src/constants/setNames.ts`
```

- [ ] **Step 5: Update the frontend twin**

`frontend/src/constants/limits.ts`, append:

```ts
/** The longest name a set can be given (code points); the backend's limit, checked by the same test. */
export const MAX_SET_NAME_INPUT_LENGTH = 64
```

`frontend/src/types/labelLayout.ts`, in `LabelItem` after `name`:

```ts
  /** The name to print instead of `name`: the set's default or edited name. */
  short_name?: string | null
```

`frontend/src/utils/layoutEngine/fields.ts`: delete `ABBREVIATIONS`, replace `abbreviateSetName` with the code below, and set `values.short_name = item.short_name || truncateSetName(name)`.

```ts
/** The backend's `truncate_set_name`: an official name, cut if it is too long for a label. */
export function truncateSetName(name: string): string {
  const chars = Array.from(name)
  if (chars.length > MAX_SET_NAME_LENGTH) {
    return chars.slice(0, MAX_SET_NAME_LENGTH - 3).join('') + '...'
  }
  return name
}
```

In `layoutEngine/__tests__/fields.test.ts` replace the `abbreviateSetName` block (and its import):

```ts
describe('short_name', () => {
  it('is the name given to the set, uncut', () => {
    const short_name = 'My very own and rather long name for this set'
    const values = labelFields({ ...set, short_name }, 'sets')
    expect(values.short_name).toBe(short_name)
    expect(values.name).toBe('Duskmourn: House of Horror')
  })

  it('is the official name cut to fit otherwise', () => {
    expect(truncateSetName('The Extremely Long Fictional Set Name Of Testing')).toBe(
      'The Extremely Long Fictional ...'
    )
  })
})
```

- [ ] **Step 6: Regenerate the fixtures**

```bash
cd backend && make layout-fixtures
cp tests/fixtures/label_layouts/label-fields.json ../frontend/src/data/
git status --short tests/fixtures ../frontend/src/data
```

Expected: only the two `label-fields.json` files changed.

- [ ] **Step 7: Verify and commit**

```bash
cd backend && make test && uv run ruff check && uv run ruff format --check . && uv run pyright
cd ../frontend && bun run test && bun run lint && bunx tsc --noEmit
git add -A backend frontend && git commit -m "feat(backend): print the set names a request sends"
```

Expected: all pass and `test_classic_golden.py` passes without a golden change.

---

### Task 2: Default names and pure helpers

**Files:**
- Create: `frontend/src/constants/setNames.ts`, `frontend/src/utils/setNames.ts`
- Modify: `frontend/src/utils/grouping.ts`
- Test: create `frontend/src/utils/__tests__/setNames.test.ts`; modify `frontend/src/utils/__tests__/grouping.test.ts`

**Interfaces:**
- Consumes: `MAX_SET_NAME_INPUT_LENGTH` from `constants/limits`.
- Produces: `type SetNames = Record<string, string>` (set id to name); `defaultSetName(set: MTGSet): string`; `displaySetName(set: MTGSet, edits: SetNames): string`; `limitSetName(text: string): string`; `cleanSetName(text: string): string`; `printedSetNames(sets: MTGSet[], edits: SetNames): SetNames`; `filterSetsByQuery(sets, query, edits?: SetNames)`.

- [ ] **Step 1: Write the failing tests**

`frontend/src/utils/__tests__/setNames.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { MTGSet } from '../../types'
import { cleanSetName, defaultSetName, displaySetName, printedSetNames } from '../setNames'

const set = (name: string, set_type = 'commander', id = name) => ({ id, name, set_type }) as MTGSet

describe('defaultSetName', () => {
  it.each([
    ['Star Trek Commander', 'CMDR Star Trek'],
    ['Marvel Super Heroes Commander', 'CMDR Marvel Super Heroes'],
    ['Duskmourn: House of Horror Commander', 'CMDR Duskmourn: House of Horror'],
    // The built-in names win over the rule.
    ['Tales of Middle-earth Commander', 'CMDR The Lord of the Rings'],
    ['Starter Commander Decks', 'CMDR Starter Decks'],
    // Commander sets the rule must leave alone.
    ['Commander 2021', 'Commander 2021'],
    ['Fallout', 'Fallout'],
    ['Doctor Who', 'Doctor Who'],
  ])('calls %s %s', (name, expected) => {
    expect(defaultSetName(set(name))).toBe(expected)
  })

  it('applies the commander rule to commander sets only', () => {
    expect(defaultSetName(set('Some Commander', 'expansion'))).toBe('Some Commander')
  })

  it('uses the built-in names of other sets', () => {
    expect(defaultSetName(set('Duel Decks: Elves vs. Goblins', 'duel_deck'))).toBe(
      'DD: Elves vs. Goblins'
    )
    expect(defaultSetName(set('constructor', 'expansion'))).toBe('constructor')
  })
})

describe('displaySetName', () => {
  it('prefers the edited name', () => {
    const trek = set('Star Trek Commander', 'commander', 'trc')
    expect(displaySetName(trek, {})).toBe('CMDR Star Trek')
    expect(displaySetName(trek, { trc: 'Trek' })).toBe('Trek')
  })
})

describe('cleanSetName', () => {
  it('tidies whitespace, control characters and length', () => {
    expect(cleanSetName('  My\t\n set\u0007 ')).toBe('My set')
    expect(cleanSetName('   ')).toBe('')
    expect(Array.from(cleanSetName('🎴'.repeat(70)))).toHaveLength(64)
  })
})

describe('printedSetNames', () => {
  it('lists the names that differ from the official ones', () => {
    const sets = [
      set('Star Trek Commander', 'commander', 'trc'),
      set('Bloomburrow', 'expansion', 'blb'),
      set('Final Fantasy Commander', 'commander', 'fic'),
    ]
    expect(printedSetNames(sets, { blb: 'Bunnies', fic: 'Final Fantasy Commander' })).toEqual({
      trc: 'CMDR Star Trek',
      blb: 'Bunnies',
    })
  })
})
```

Add to the `filterSetsByQuery` block in `grouping.test.ts`:

```ts
  it('matches the edited, default and official names', () => {
    const trek = {
      ...mockSets[0],
      id: 'trek',
      name: 'Star Trek Commander',
      set_type: 'commander',
    }
    expect(filterSetsByQuery([trek], 'cmdr star')).toHaveLength(1)
    expect(filterSetsByQuery([trek], 'trek commander')).toHaveLength(1)
    expect(filterSetsByQuery([trek], 'enterprise', { trek: 'Enterprise' })).toHaveLength(1)
    expect(filterSetsByQuery([trek], 'enterprise')).toHaveLength(0)
  })
```

- [ ] **Step 2: Run them and see them fail**

Run: `cd frontend && bunx vitest run src/utils/__tests__/setNames.test.ts src/utils/__tests__/grouping.test.ts`
Expected: FAIL, `../setNames` not found.

- [ ] **Step 3: Implement**

Generate `frontend/src/constants/setNames.ts` from Step 1 of Task 1, leaving out what the rule produces:

```bash
cd frontend && python3 - "$SCRATCH/old-names.json" > src/constants/setNames.ts <<'PY'
import json, sys
names = json.load(open(sys.argv[1]))
print("""/**
 * The names the app gives sets until the user renames them, by Scryfall's name. Most are
 * shortened to fit a label. "X Commander" sets need no entry unless their name is special:
 * `defaultSetName` calls them "CMDR X".
 */
export const BUILT_IN_SET_NAMES: ReadonlyMap<string, string> = new Map([""")
for official, short in sorted(names.items()):
    if official.endswith(" Commander") and short == "CMDR " + official.removesuffix(" Commander"):
        continue
    print(f"  [{json.dumps(official)}, {json.dumps(short)}],")
print("])")
PY
bunx prettier --write src/constants/setNames.ts
```

`frontend/src/utils/setNames.ts`:

```ts
/** What a set is called in the list and on labels. */
import { MAX_SET_NAME_INPUT_LENGTH } from '../constants/limits'
import { BUILT_IN_SET_NAMES } from '../constants/setNames'
import type { MTGSet } from '../types'

/** Set id → name. */
export type SetNames = Record<string, string>

const COMMANDER_SUFFIX = ' Commander'

/** The set's name until the user edits it. */
export function defaultSetName(set: MTGSet): string {
  const builtIn = BUILT_IN_SET_NAMES.get(set.name)
  if (builtIn !== undefined) return builtIn
  if (set.set_type === 'commander' && set.name.endsWith(COMMANDER_SUFFIX)) {
    return `CMDR ${set.name.slice(0, -COMMANDER_SUFFIX.length)}`
  }
  return set.name
}

/** The user's name for the set, else its default. */
export function displaySetName(set: MTGSet, edits: SetNames): string {
  return edits[set.id] ?? defaultSetName(set)
}

/** `text` cut to the longest name allowed, never through the middle of a character. */
export function limitSetName(text: string): string {
  return Array.from(text).slice(0, MAX_SET_NAME_INPUT_LENGTH).join('')
}

/** A typed name as it is stored: single spaces, no control characters, not too long. */
export function cleanSetName(text: string): string {
  const tidy = text.replace(/\s+/g, ' ').replace(/\p{Cc}/gu, '').trim()
  return limitSetName(tidy).trim()
}

/** The names a PDF must be told: those that differ from Scryfall's. */
export function printedSetNames(sets: MTGSet[], edits: SetNames): SetNames {
  const names: SetNames = {}
  for (const set of sets) {
    const name = displaySetName(set, edits)
    if (name !== set.name) names[set.id] = name
  }
  return names
}
```

In `frontend/src/utils/grouping.ts` import `displaySetName, type SetNames` from `./setNames` and change `filterSetsByQuery`:

```ts
/**
 * Filter sets by search query (case-insensitive, surrounding whitespace
 * ignored: mobile autocomplete often leaves a trailing space).
 * Matches the name shown (`edits` are the user's own), Scryfall's name and the set code.
 */
export function filterSetsByQuery(sets: MTGSet[], query: string, edits: SetNames = {}): MTGSet[] {
  const lowerQuery = query.trim().toLowerCase()
  if (!lowerQuery) {
    return sets
  }

  return sets.filter(set =>
    [displaySetName(set, edits), set.name, set.code].some(text =>
      text.toLowerCase().includes(lowerQuery)
    )
  )
}
```

- [ ] **Step 4: Check every old name survives**

```bash
cd frontend && cat > "$SCRATCH/check-names.ts" <<TS
import old from '$SCRATCH/old-names.json'
import { defaultSetName } from '$PWD/src/utils/setNames'
const bad = Object.entries(old).filter(([name, short]) =>
  defaultSetName({ id: '', name, set_type: name.endsWith(' Commander') ? 'commander' : 'x' } as never) !== short)
console.log(Object.keys(old).length, 'names,', bad.length, 'changed', bad)
TS
bun "$SCRATCH/check-names.ts"
```

Expected: `75 names, 0 changed []`.

- [ ] **Step 5: Verify and commit**

```bash
bun run test && bun run lint && bunx tsc --noEmit
git add -A src && git commit -m "feat(frontend): add default set names"
```

---

### Task 3: `useSetNames`

**Files:**
- Create: `frontend/src/hooks/useSetNames.ts`
- Test: `frontend/src/hooks/__tests__/useSetNames.test.ts`

**Interfaces:**
- Consumes: `SetNames`, `cleanSetName`, `defaultSetName` (Task 2).
- Produces: `useSetNames(): { setNames: SetNames; renameSet: (set: MTGSet, text: string) => boolean; resetSetName: (setId: string) => boolean; resetAllSetNames: () => boolean }`. The functions are stable and return false when the browser refused to store the change.

- [ ] **Step 1: Write the failing tests**

```ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { MTGSet } from '../../types'
import { useSetNames } from '../useSetNames'

const KEY = 'mtg-label-set-names'
const trek = { id: 'trc', name: 'Star Trek Commander', set_type: 'commander' } as MTGSet
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown

function setup() {
  const { result } = renderHook(() => useSetNames())
  const rename = (text: string) => {
    let saved!: boolean
    act(() => {
      saved = result.current.renameSet(trek, text)
    })
    return saved
  }
  return { result, rename }
}

describe('useSetNames', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('stores a cleaned name', () => {
    const { result, rename } = setup()
    expect(rename('  My  Trek ')).toBe(true)
    expect(result.current.setNames).toEqual({ trc: 'My Trek' })
    expect(stored()).toEqual({ trc: 'My Trek' })
  })

  it('keeps the official name as an edit when the default differs', () => {
    const { result, rename } = setup()
    rename('Star Trek Commander')
    expect(result.current.setNames).toEqual({ trc: 'Star Trek Commander' })
  })

  it.each(['', '   ', 'CMDR Star Trek'])('drops the edit when saving %j', text => {
    const { result, rename } = setup()
    rename('Mine')
    expect(rename(text)).toBe(true)
    expect(result.current.setNames).toEqual({})
    expect(stored()).toBeNull()
  })

  it('resets one name, then all', () => {
    localStorage.setItem(KEY, JSON.stringify({ a: 'A', b: 'B', gone: 'C' }))
    const { result } = setup()
    act(() => void result.current.resetSetName('a'))
    expect(result.current.setNames).toEqual({ b: 'B', gone: 'C' })
    act(() => void result.current.resetAllSetNames())
    expect(result.current.setNames).toEqual({})
    expect(stored()).toBeNull()
  })

  it('drops only the invalid entries it reads', () => {
    localStorage.setItem(KEY, JSON.stringify({ a: 'A', b: 5, c: '  ', d: 'x'.repeat(70) }))
    expect(setup().result.current.setNames).toEqual({ a: 'A', d: 'x'.repeat(64) })
  })

  it('ignores stored data that is not an object', () => {
    localStorage.setItem(KEY, '["a"]')
    expect(setup().result.current.setNames).toEqual({})
  })

  it('reports a failed write and keeps the name, but not when nothing changes', () => {
    const { result, rename } = setup()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    expect(rename('Mine')).toBe(false)
    expect(result.current.setNames).toEqual({})
    expect(rename('CMDR Star Trek')).toBe(true)
  })

  it('follows other tabs', () => {
    const { result } = setup()
    localStorage.setItem(KEY, JSON.stringify({ trc: 'Other tab' }))
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
    })
    expect(result.current.setNames).toEqual({ trc: 'Other tab' })
  })
})
```

- [ ] **Step 2: Run them and see them fail**

Run: `bunx vitest run src/hooks/__tests__/useSetNames.test.ts`
Expected: FAIL, `../useSetNames` not found.

- [ ] **Step 3: Implement `frontend/src/hooks/useSetNames.ts`**

```ts
import { useCallback, useEffect, useState } from 'react'
import type { MTGSet } from '../types'
import { isRecord } from '../utils/guards'
import {
  getStorageItem,
  removeStorageItem,
  setStorageItem,
  STORAGE_PREFIX,
} from '../utils/localStorage'
import { cleanSetName, defaultSetName, type SetNames } from '../utils/setNames'

const STORAGE_KEY = 'set-names'

function readStored(): SetNames {
  const stored = getStorageItem(STORAGE_KEY)
  const names: SetNames = {}
  if (!isRecord(stored)) return names
  // Keep every usable name; one bad entry shouldn't cost the rest.
  for (const [id, value] of Object.entries(stored)) {
    const name = typeof value === 'string' ? cleanSetName(value) : ''
    if (name) names[id] = name
  }
  return names
}

function store(names: SetNames): boolean {
  return Object.keys(names).length === 0
    ? removeStorageItem(STORAGE_KEY)
    : setStorageItem(STORAGE_KEY, names)
}

/**
 * The names the user gave sets, in localStorage (shared by every tab). Only edits are
 * stored, so a default name that changes later reaches everyone who didn't edit that set.
 * Like useLabelLayouts, a change starts from what storage holds now, and the state only
 * follows a write that succeeded: the functions return false when it didn't.
 */
export function useSetNames() {
  const [setNames, setSetNames] = useState<SetNames>(readStored)

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === `${STORAGE_PREFIX}${STORAGE_KEY}`) {
        setSetNames(readStored())
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  /** Gives the set this name, or its default back when `name` is undefined. */
  const change = useCallback((setId: string, name: string | undefined): boolean => {
    const { [setId]: current, ...others } = readStored()
    const next = name === undefined ? others : { ...others, [setId]: name }
    // Nothing to write, so full or disabled storage is no problem.
    if (current !== name && !store(next)) return false
    setSetNames(next)
    return true
  }, [])

  const renameSet = useCallback(
    (set: MTGSet, text: string): boolean => {
      const name = cleanSetName(text)
      return change(set.id, name && name !== defaultSetName(set) ? name : undefined)
    },
    [change]
  )

  const resetSetName = useCallback((setId: string) => change(setId, undefined), [change])

  const resetAllSetNames = useCallback((): boolean => {
    if (!store({})) return false
    setSetNames({})
    return true
  }, [])

  return { setNames, renameSet, resetSetName, resetAllSetNames }
}
```

- [ ] **Step 4: Verify and commit**

```bash
bunx vitest run src/hooks/__tests__/useSetNames.test.ts && bun run lint && bunx tsc --noEmit
git add -A src && git commit -m "feat(frontend): store the names users give sets"
```

Expected: PASS.

---

### Task 4: Rename a set in its row

**Files:**
- Create: `frontend/src/components/SetItem/SetNameField.tsx`
- Modify: `frontend/src/components/icons.tsx`, `frontend/src/components/GroupedChecklist/CheckRow.tsx`, `frontend/src/components/GroupedChecklist/ChecklistItem.tsx`, `frontend/src/components/SetItem/SetItem.tsx`, `frontend/src/components/SetList/SetList.tsx`, `frontend/src/hooks/useSetBrowser.ts`, `frontend/src/App.tsx`
- Test: `SetItem.test.tsx`, `SetList.test.tsx`, `frontend/src/__tests__/integration/app.test.tsx`

**Interfaces:**
- Consumes: `useSetNames` (Task 3), `displaySetName`, `limitSetName`, `SetNames` (Task 2), `STORAGE_ERROR` from `hooks/useLabelLayouts`.
- Produces: icons `PencilIcon`, `ResetIcon`, `TagIcon`; `SetItem` props `name: string`, `isEdited: boolean`, `onRename: (set: MTGSet, text: string) => boolean`, `onResetName: (setId: string) => boolean`; `SetList` props `setNames: SetNames`, `onRenameSet`, `onResetSetName` (same signatures); `useSetBrowser(sets, query, actions, setNames?: SetNames)`; in `App`, `setNamesApi = useSetNames()`.

- [ ] **Step 1: Write the failing tests**

Rewrite `SetItem.test.tsx`'s render calls to go through one helper, keeping the existing assertions, and add the renaming block:

```tsx
import type { ComponentProps } from 'react'
import userEvent from '@testing-library/user-event'
import { STORAGE_ERROR } from '../../hooks/useLabelLayouts'

function renderItem(overrides: Partial<ComponentProps<typeof SetItem>> = {}) {
  const props = {
    set: mockSet,
    name: mockSet.name,
    isEdited: false,
    isSelected: false,
    quantity: 1,
    showQuantityInput: false,
    onToggle: vi.fn(),
    onQuantityChange: vi.fn(),
    onRename: vi.fn(() => true),
    onResetName: vi.fn(() => true),
    ...overrides,
  }
  render(<SetItem {...props} />)
  return { props, user: userEvent.setup() }
}

describe('SetItem renaming', () => {
  const pencil = () => screen.getByRole('button', { name: /^Rename/ })
  const field = () => screen.getByRole('textbox', { name: 'Name for Test Set' })

  it('saves with Enter and returns to the pencil without ticking the set', async () => {
    const { props, user } = renderItem({ name: 'Shown' })
    await user.click(pencil())
    expect(field()).toHaveFocus()
    expect(field()).toHaveValue('Shown')
    // The name starts selected, so typing replaces it.
    await user.keyboard('Mine{Enter}')
    expect(props.onRename).toHaveBeenCalledExactlyOnceWith(mockSet, 'Mine')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(pencil()).toHaveFocus()
    expect(props.onToggle).not.toHaveBeenCalled()
  })

  it('saves when the field loses focus', async () => {
    const { props, user } = renderItem()
    await user.click(pencil())
    await user.keyboard('Mine')
    await user.click(document.body)
    expect(props.onRename).toHaveBeenCalledExactlyOnceWith(mockSet, 'Mine')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('cancels with Escape', async () => {
    const { props, user } = renderItem()
    await user.click(pencil())
    await user.keyboard('Mine{Escape}')
    expect(props.onRename).not.toHaveBeenCalled()
    expect(pencil()).toHaveFocus()
  })

  it('stays open and explains when the name cannot be stored', async () => {
    const { user } = renderItem({ onRename: () => false })
    await user.click(pencil())
    await user.keyboard('Mine{Enter}')
    expect(field()).toHaveValue('Mine')
    expect(screen.getByRole('alert')).toHaveTextContent(STORAGE_ERROR)
  })

  it('stops at 64 characters', async () => {
    const { user } = renderItem()
    await user.click(pencil())
    await user.paste('x'.repeat(70))
    expect(field()).toHaveValue('x'.repeat(64))
  })

  it('marks and resets only an edited name', async () => {
    const { props, user } = renderItem({ name: 'Mine', isEdited: true })
    expect(screen.getByRole('img', { name: 'Edited name' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reset Mine' }))
    expect(props.onResetName).toHaveBeenCalledExactlyOnceWith('test-1')
    expect(pencil()).toHaveFocus()
  })

  it('does not mark a built-in name, and shows the official one in the tooltip', () => {
    renderItem({ name: 'CMDR Test' })
    expect(screen.queryByRole('img', { name: 'Edited name' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Reset/ })).not.toBeInTheDocument()
    expect(screen.getByTitle('Test Set')).toHaveTextContent('CMDR Test')
  })
})
```

Add `setNames={{}} onRenameSet={vi.fn()} onResetSetName={vi.fn()}` to both renders in `SetList.test.tsx`.

Add to `app.test.tsx`:

```tsx
  it('renames a set, finds it by either name and resets it', async () => {
    stubApi()
    const user = renderApp()
    await user.click(await screen.findByRole('button', { name: 'Expansion' }))
    await user.click(screen.getByRole('button', { name: 'Rename Alpha Set' }))
    await user.keyboard('First{Enter}')
    expect(screen.getByRole('checkbox', { name: /First/ })).toBeInTheDocument()

    const search = searchBox()
    for (const query of ['first', 'alpha']) {
      await user.clear(search)
      await user.type(search, query)
      expect(await screen.findByText('(1 set found)')).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: /First/ })).toBeInTheDocument()
    }

    await user.click(screen.getByRole('button', { name: 'Reset First' }))
    expect(screen.getByRole('checkbox', { name: 'Alpha Set' })).toBeInTheDocument()
  })
```

- [ ] **Step 2: Run them and see them fail**

Run: `bunx vitest run src/components/SetItem src/components/SetList src/__tests__/integration/app.test.tsx`
Expected: FAIL, no `Rename` button.

- [ ] **Step 3: Implement**

`icons.tsx`, append:

```tsx
/** For buttons that edit text in place. */
export function PencilIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z" />
      <path d="m15 5 4 4" />
    </StrokeIcon>
  )
}

/** An arrow turning back, for returning to a default. */
export function ResetIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </StrokeIcon>
  )
}

/** A name tag, for what the user named. */
export function TagIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z" />
      <path d="M7.5 7.5h.01" />
    </StrokeIcon>
  )
}
```

`CheckRow.tsx`: add two props and use them.

```tsx
  /** Drawn after the name, inside the label. */
  mark?: ReactNode
  /** Drawn in place of the label, while its text is being edited. */
  editor?: ReactNode
```

```tsx
      <input
        type="checkbox"
        id={inputId}
        checked={checked}
        onChange={onChange}
        // The label names it otherwise.
        aria-label={editor ? name : undefined}
        className="checkbox mr-2"
      />
      {editor ?? (
        <label
          className="flex items-center cursor-pointer flex-1 min-w-0"
          htmlFor={inputId}
          title={title}
        >
          {icon}
          <span className="truncate text-base">{name}</span>
          {mark}
        </label>
      )}
      {children}
```

`ChecklistItem.tsx`: add optional props `title?: string`, `mark?: ReactNode`, `editor?: ReactNode` and `actions?: ReactNode` (`/** Buttons drawn after the label. */`). Pass `title`, `mark` and `editor` to `CheckRow`, and render `{actions}` before the quantity input.

`SetNameField.tsx`:

```tsx
import { useId, useState } from 'react'
import { STORAGE_ERROR } from '../../hooks/useLabelLayouts'
import { limitSetName } from '../../utils/setNames'

interface SetNameFieldProps {
  /** Scryfall's name, which says what set the field is for. */
  officialName: string
  name: string
  /** Returns false when the name couldn't be stored. */
  onSave: (text: string) => boolean
  /** `refocus`: the keyboard closed it, so focus shouldn't be lost with the field. */
  onClose: (refocus: boolean) => void
}

/** The text field that replaces a set's name while it is edited. */
export function SetNameField({ officialName, name, onSave, onClose }: SetNameFieldProps) {
  const [draft, setDraft] = useState(name)
  const [failed, setFailed] = useState(false)
  const errorId = useId()

  const save = (refocus: boolean) => {
    if (onSave(draft)) onClose(refocus)
    else setFailed(true)
  }

  return (
    <div className="min-w-0 flex-1">
      <input
        type="text"
        // Opened by the pencil button: typing is what comes next.
        autoFocus
        onFocus={e => e.target.select()}
        value={draft}
        onChange={e => setDraft(limitSetName(e.target.value))}
        onBlur={() => save(false)}
        onKeyDown={e => {
          // While an input method composes, Enter and Escape are its own.
          if (e.nativeEvent.isComposing) return
          if (e.key !== 'Enter' && e.key !== 'Escape') return
          // Closing moves focus to the pencil, which this same key press would then click.
          e.preventDefault()
          if (e.key === 'Enter') save(true)
          else onClose(true)
        }}
        aria-label={`Name for ${officialName}`}
        aria-invalid={failed}
        aria-describedby={failed ? errorId : undefined}
        className="field h-7 w-full px-1.5 py-0.5"
      />
      {failed && (
        <p id={errorId} role="alert" className="hint hint-danger mt-1">
          {STORAGE_ERROR}
        </p>
      )}
    </div>
  )
}
```

`SetItem.tsx`:

```tsx
import { memo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { MTGSet } from '../../types'
import { ChecklistItem } from '../GroupedChecklist/ChecklistItem'
import { PencilIcon, ResetIcon, TagIcon } from '../icons'
import { SetNameField } from './SetNameField'

interface SetItemProps {
  set: MTGSet
  /** The name shown and printed: the user's, or the set's default. */
  name: string
  /** Whether the user gave it that name. */
  isEdited: boolean
  isSelected: boolean
  quantity: number
  showQuantityInput: boolean
  onToggle: (setId: string) => void
  onQuantityChange: (setId: string, quantity: number) => void
  /** Both return false when the change couldn't be stored. */
  onRename: (set: MTGSet, text: string) => boolean
  onResetName: (setId: string) => boolean
  /** The set symbol as a `data:` URI (see useSetIcons). */
  iconUri?: string
  iconsLoaded?: boolean
}

/** A set's checkbox row, with the set symbol beside its name, which can be edited. */
export const SetItem = memo(function SetItem({
  set,
  name,
  isEdited,
  onRename,
  onResetName,
  iconUri,
  iconsLoaded,
  ...rest
}: SetItemProps) {
  const [editing, setEditing] = useState(false)
  const pencilRef = useRef<HTMLButtonElement>(null)
  const iconSrc =
    iconUri ??
    (iconsLoaded
      ? set.icon_svg_uri // icons loaded but this set wasn't cached — use fallback
      : undefined) // still loading — don't trigger Scryfall requests

  const closeEditor = (refocus: boolean) => {
    // The pencil has to be back on the page before it can take focus.
    flushSync(() => setEditing(false))
    if (refocus) pencilRef.current?.focus()
  }

  return (
    <ChecklistItem
      id={set.id}
      inputId={`set-${set.id}`}
      name={name}
      title={name === set.name ? name : set.name}
      icon={
        iconSrc && (
          <img
            src={iconSrc}
            alt=""
            width={20}
            height={20}
            loading="lazy"
            className="set-icon w-5 h-5 mr-1 flex-shrink-0"
          />
        )
      }
      mark={
        isEdited && (
          <span role="img" aria-label="Edited name" className="ml-1.5 shrink-0 text-mtg-accent">
            <TagIcon size={14} />
          </span>
        )
      }
      editor={
        editing ? (
          <SetNameField
            officialName={set.name}
            name={name}
            onSave={text => onRename(set, text)}
            onClose={closeEditor}
          />
        ) : undefined
      }
      actions={
        !editing && (
          <>
            {isEdited && (
              <button
                type="button"
                onClick={() => {
                  // The button goes away with the edit.
                  if (onResetName(set.id)) pencilRef.current?.focus()
                }}
                aria-label={`Reset ${name}`}
                title="Reset to the default name"
                className="btn btn-ghost size-7 shrink-0 px-0"
              >
                <ResetIcon size={14} />
              </button>
            )}
            <button
              ref={pencilRef}
              type="button"
              onClick={() => setEditing(true)}
              aria-label={`Rename ${name}`}
              title="Rename"
              className="btn btn-ghost size-7 shrink-0 px-0"
            >
              <PencilIcon size={14} />
            </button>
          </>
        )
      }
      {...rest}
    />
  )
})
```

`SetList.tsx`: add the props

```tsx
  /** The names the user gave sets. */
  setNames: SetNames
  onRenameSet: (set: MTGSet, text: string) => boolean
  onResetSetName: (setId: string) => boolean
```

import `displaySetName, type SetNames` from `../../utils/setNames`, and give `SetItem`:

```tsx
          name={displaySetName(set, setNames)}
          isEdited={setNames[set.id] !== undefined}
          onRename={onRenameSet}
          onResetName={onResetSetName}
```

`useSetBrowser.ts`: import `type SetNames` from `../utils/setNames`, then

```ts
/** What a browser with no edited names passes: one object, so the memo below holds. */
const NO_EDITS: SetNames = {}

export function useSetBrowser(
  sets: MTGSet[],
  query: string,
  actions: SetSelectionActions,
  setNames: SetNames = NO_EDITS
) {
```

```ts
  const filteredSets = useMemo(
    () => filterSetsByQuery(sets, query, setNames),
    [sets, query, setNames]
  )
```

(Keep the existing doc comment directly above the function.)

`App.tsx`: `const setNamesApi = useSetNames()` and `const { setNames } = setNamesApi` after `useSetFilterPreferences`; pass `setNames` as `useSetBrowser`'s fourth argument; give `SetList` `setNames={setNames}`, `onRenameSet={setNamesApi.renameSet}`, `onResetSetName={setNamesApi.resetSetName}`.

- [ ] **Step 4: Verify and commit**

```bash
bun run test && bun run lint && bunx tsc --noEmit && bun run format:check
git add -A src && git commit -m "feat(frontend): rename sets in the list"
```

Expected: PASS.

---

### Task 5: Print and preview the names

**Files:**
- Modify: `frontend/src/api/client.ts`, `frontend/src/utils/printJob.ts`, `frontend/src/components/LabelLayoutEditor/samples.ts`, `frontend/src/App.tsx`
- Test: `frontend/src/api/__tests__/client.setNames.test.ts` (new), `frontend/src/utils/__tests__/printJob.test.ts`, `frontend/src/components/LabelLayoutEditor/samples.test.ts`

**Interfaces:**
- Consumes: `printedSetNames`, `displaySetName`, `SetNames` (Task 2); `setNames` in `App` (Task 4); `LabelItem.short_name` (Task 1).
- Produces: `GeneratePDFOptions.setNames?: Record<string, string>`; `PrintInputs.setNames?: SetNames`, the printed names of the selected sets.

- [ ] **Step 1: Write the failing tests**

`client.setNames.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { generatePDF } from '../client'

async function sentNames(options: Partial<Parameters<typeof generatePDF>[0]>) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['pdf']) })
  vi.stubGlobal('fetch', fetchMock)
  await generatePDF({
    setIds: ['s1'],
    template: 'avery5160',
    placeholders: 0,
    viewMode: 'sets',
    ...options,
  })
  return (fetchMock.mock.calls[0][1].body as FormData).get('set_names')
}

describe('generatePDF setNames', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends them as JSON', async () => {
    expect(await sentNames({ setNames: { s1: 'Mine, "really"' } })).toBe(
      '{"s1":"Mine, \\"really\\""}'
    )
  })

  it('omits them when there are none, and in the types view', async () => {
    expect(await sentNames({})).toBeNull()
    expect(await sentNames({ setNames: {} })).toBeNull()
    expect(await sentNames({ viewMode: 'types', setNames: { s1: 'Mine' } })).toBeNull()
  })
})
```

Add to `printJob.test.ts`:

```ts
  it('sends the set names with sets and the matrix, not with types', () => {
    const inputs = { ...base, setNames: { a: 'Mine' } }
    expect(printJob({ ...inputs, viewMode: 'sets' }).request.setNames).toEqual({ a: 'Mine' })
    expect(printJob({ ...inputs, viewMode: 'matrix' }).request.setNames).toEqual({ a: 'Mine' })
    expect(printJob({ ...inputs, viewMode: 'types' }).request.setNames).toBeUndefined()
  })
```

Add to the `sampleRequest` block in `samples.test.ts`:

```ts
  it('asks for the name the sample shows', () => {
    const renamed = { ...set, item: { ...set.item, short_name: 'Mine' } }
    expect(sampleLabel(renamed, 'set').values.short_name).toBe('Mine')
    expect(sampleRequest(renamed, 'letter')).toEqual({
      viewMode: 'sets',
      setIds: ['set-uuid'],
      setNames: { 'set-uuid': 'Mine' },
      letters: ['A'],
    })
  })
```

- [ ] **Step 2: Run them and see them fail**

Run: `bunx vitest run src/api src/utils/__tests__/printJob.test.ts src/components/LabelLayoutEditor/samples.test.ts`
Expected: FAIL, `set_names` is null and `setNames` undefined.

- [ ] **Step 3: Implement**

`client.ts`, in `GeneratePDFOptions` after `rarities`, then destructure it, then after the `rarities` block:

```ts
  // Set id → the name to print instead of Scryfall's; sets view only.
  setNames?: Record<string, string>
```

```ts
  if (viewMode === 'sets' && setNames && Object.keys(setNames).length > 0) {
    formData.append('set_names', JSON.stringify(setNames))
  }
```

`printJob.ts`: add `/** The selected sets' names that differ from Scryfall's (see printedSetNames). */ setNames?: SetNames` to `PrintInputs` (import the type from `./setNames`), destructure `setNames`, and add `setNames,` after `setIds: ids,` in the sets request.

`samples.ts`: add `| 'setNames'` to `SampleRequest` and build the base as:

```ts
  const { short_name } = sample.item
  const base: SampleRequest = {
    viewMode: 'sets',
    setIds: [sample.id],
    ...(short_name && { setNames: { [sample.id]: short_name } }),
  }
```

`App.tsx`: import `displaySetName, printedSetNames` from `./utils/setNames`.

```tsx
  // Only the names that differ from Scryfall's, which the backend already has.
  const selectedSetNames = useMemo(() => {
    const selected = new Set(selection.selectedSetIds)
    return printedSetNames(
      rawSets.filter(s => selected.has(s.id)),
      setNames
    )
  }, [rawSets, selection.selectedSetIds, setNames])
```

Add `setNames: selectedSetNames,` to `printInputs`. In `sampleSet` use `name: displaySetName(first, setNames)` and add `setNames` to the dependencies. In `layoutSamples` set

```tsx
      item: { ...s, short_name: printedSetNames([s], setNames)[s.id] },
```

and add `setNames` to the dependencies.

- [ ] **Step 4: Verify and commit**

```bash
bun run test && bun run lint && bunx tsc --noEmit && bun run format:check
git add -A src && git commit -m "feat(frontend): print the names users give sets"
```

Expected: PASS.

---

### Task 6: Reset names in the Filters panel

**Files:**
- Create: `frontend/src/components/SetFilterCustomizer/SetNamesCard.tsx`
- Modify: `frontend/src/components/SetFilterCustomizer/SetFilterCustomizer.tsx`, `frontend/src/App.tsx`
- Test: `frontend/src/components/SetFilterCustomizer/__tests__/SetNamesCard.test.tsx`, and `makeProps` in `SetFilterCustomizer.test.tsx`

**Interfaces:**
- Consumes: `SetNames` (Task 2), `resetSetName`, `resetAllSetNames` (Task 3), `ResetIcon` (Task 4).
- Produces: `SetNamesCard({ allSets, setNames, onReset, onResetAll })`; `SetFilterCustomizer` props `setNames: SetNames`, `onResetSetName: (setId: string) => void`, `onResetAllSetNames: () => void`.

- [ ] **Step 1: Write the failing tests**

`SetNamesCard.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MTGSet } from '../../../types'
import { SetNamesCard } from '../SetNamesCard'

const allSets = [
  { id: 'a', name: 'Alpha Set' },
  { id: 'b', name: 'Beta Set' },
  { id: 'c', name: 'Gamma Core' },
] as MTGSet[]

function renderCard(setNames: Record<string, string>) {
  const props = { allSets, setNames, onReset: vi.fn(), onResetAll: vi.fn() }
  render(<SetNamesCard {...props} />)
  return { props, user: userEvent.setup() }
}

describe('SetNamesCard', () => {
  it('lists the edited names in order, each with the official name', () => {
    renderCard({ a: 'Zed', c: 'Core' })
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual([
      'CoreGamma Core',
      'ZedAlpha Set',
    ])
  })

  it('resets one name or all of them', async () => {
    const { props, user } = renderCard({ a: 'Zed', c: 'Core' })
    await user.click(screen.getByRole('button', { name: 'Reset Zed' }))
    expect(props.onReset).toHaveBeenCalledExactlyOnceWith('a')
    await user.click(screen.getByRole('button', { name: 'Reset all names' }))
    expect(props.onResetAll).toHaveBeenCalledOnce()
  })

  it('can still reset names of sets that are gone', () => {
    renderCard({ gone: 'Old' })
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Reset all names' })).toBeInTheDocument()
  })

  it('says how to rename a set when none is', () => {
    renderCard({})
    expect(screen.getByText(/pencil/)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
```

In `SetFilterCustomizer.test.tsx` add `setNames: {}, onResetSetName: vi.fn(), onResetAllSetNames: vi.fn(),` to `makeProps`, and extend the "Reset to defaults" test:

```tsx
    const onResetAllSetNames = vi.fn()
    render(<SetFilterCustomizer {...makeProps({ onReset, onResetAllSetNames })} />)
    fireEvent.click(screen.getByRole('button', { name: /reset to defaults/i }))
    expect(onReset).toHaveBeenCalled()
    expect(onResetAllSetNames).not.toHaveBeenCalled()
```

- [ ] **Step 2: Run them and see them fail**

Run: `bunx vitest run src/components/SetFilterCustomizer`
Expected: FAIL, `../SetNamesCard` not found.

- [ ] **Step 3: Implement**

`SetNamesCard.tsx`:

```tsx
import type { MTGSet } from '../../types'
import type { SetNames } from '../../utils/setNames'
import { ResetIcon } from '../icons'
import { SettingsCard } from '../TemplateCustomizer/SettingsCard'

interface SetNamesCardProps {
  allSets: MTGSet[]
  /** The names the user gave sets. */
  setNames: SetNames
  onReset: (setId: string) => void
  onResetAll: () => void
}

/** The sets the user renamed, and the way back to their default names. */
export function SetNamesCard({ allSets, setNames, onReset, onResetAll }: SetNamesCardProps) {
  const renamed = allSets
    .flatMap(set => {
      const name = setNames[set.id]
      return name === undefined ? [] : [{ id: set.id, name, officialName: set.name }]
    })
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <SettingsCard title="Set Names">
      {Object.keys(setNames).length === 0 ? (
        <p className="hint">
          Click the pencil beside a set to change the name on its labels. The sets you rename are
          listed here.
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1">
            {renamed.map(({ id, name, officialName }) => (
              <li key={id} className="flex items-center gap-2 px-1">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base" title={name}>
                    {name}
                  </p>
                  <p className="hint truncate" title={officialName}>
                    {officialName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onReset(id)}
                  aria-label={`Reset ${name}`}
                  title="Reset to the default name"
                  className="btn btn-ghost size-7 shrink-0 px-0"
                >
                  <ResetIcon size={14} />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={onResetAll} className="btn mt-3">
            Reset all names
          </button>
        </>
      )}
    </SettingsCard>
  )
}
```

`SetFilterCustomizer.tsx`: add the three props, and after the block holding "Reset to defaults" (still inside the `container` div):

```tsx
          {/* Not a filter, so below their reset button, which leaves names alone. */}
          <div className="mt-4 border-t border-mtg-border pt-4">
            <SetNamesCard
              allSets={allSets}
              setNames={setNames}
              onReset={onResetSetName}
              onResetAll={onResetAllSetNames}
            />
          </div>
```

`App.tsx`, on `SetFilterCustomizer`:

```tsx
            setNames={setNames}
            onResetSetName={setNamesApi.resetSetName}
            onResetAllSetNames={setNamesApi.resetAllSetNames}
```

- [ ] **Step 4: Verify and commit**

```bash
bun run test && bun run lint && bunx tsc --noEmit && bun run format:check
git add -A src && git commit -m "feat(frontend): reset set names in the filters panel"
```

Expected: PASS.

---

### Task 7: Browser journey, docs and a look at the real app

**Files:**
- Modify: `frontend/e2e/labels.spec.ts`, `frontend/CLAUDE.md`, `frontend/index.html`

- [ ] **Step 1: Add the journey to `labels.spec.ts`**

```ts
test('prints a set under the name the user gave it, also after a reload', async ({ page, api }) => {
  await page.goto('/')
  await button(page, 'Expansion').click()
  await button(page, 'Rename Alpha Set').click()
  await page.getByRole('textbox', { name: 'Name for Alpha Set' }).fill('My Alpha')
  await page.keyboard.press('Enter')
  await expect(button(page, 'Rename My Alpha')).toBeFocused()
  await checkbox(page, 'My Alpha').check()

  await page.reload()
  await expect(checkbox(page, 'My Alpha')).toBeChecked()

  const downloading = page.waitForEvent('download')
  await button(page, 'PDF').click()
  await downloading
  expect(JSON.parse(String(api.pdfRequests[0].get('set_names')))).toEqual({ alp: 'My Alpha' })
})
```

Run: `bun run test:e2e`
Expected: 5 passed.

- [ ] **Step 2: Update the docs**

`frontend/CLAUDE.md`, a paragraph at the end of Architecture:

```markdown
Set names: a set shows and prints the user's own name (`useSetNames`, localStorage, edits only), else its default from `defaultSetName` (`src/utils/setNames.ts`): the built-in map in `src/constants/setNames.ts`, then "X Commander" → "CMDR X", then Scryfall's name. The PDF request sends the names that differ from Scryfall's as `set_names`; layouts print them as `{short_name}`, while `{name}` stays Scryfall's.
```

`frontend/index.html`, "Your own design":

```html
              <p class="mt-1">
                Rename any set to suit your collection. The layout editor lets you move, resize and
                restyle everything on the label. Your selections, names, templates and layouts are
                saved in your browser.
              </p>
```

- [ ] **Step 3: Check the real app**

Run both servers (`uv run uvicorn main:app --port 8080`; `VITE_API_BASE_URL=http://localhost:8080 bun run dev`) and check in a browser, light and dark, desktop and phone width:

- Star Trek Commander shows as `CMDR Star Trek`, with no edited mark.
- Rename a set: the row doesn't jump, the mark and reset button appear, long names are cut with an ellipsis before the buttons.
- The PDF, Matrix sample and layout previews show the new name.
- The Filters panel lists the edit; "Reset to defaults" keeps it, "Reset all names" removes it.

- [ ] **Step 4: Run everything and commit**

```bash
cd backend && make check && make test
cd ../frontend && bun run test && bun run lint && bun run format:check && bun run build && bun run test:e2e && bunx knip
git add -A . && git commit -m "docs(frontend): describe editable set names"
```

Expected: all pass; `git grep -in "abbreviat" -- backend/src frontend/src` finds nothing about set names.
