# Editable set names

Users can change the name printed for any set. The built-in short names
(`ABBREVIATION_MAP`) move from the backend to the frontend and become the
defaults.

## Terms

- **Official name**: Scryfall's name, `Star Trek Commander`.
- **Default name**: what the app calls the set before the user edits it,
  `CMDR Star Trek`. For most sets it is the official name.
- **Edited name**: the user's own name. It replaces the default.
- **Display name**: the edited name if there is one, else the default.

## Behaviour

### Set list

- Each row shows the display name. Long names are cut off, so the tooltip holds
  the display name, followed by the official name in brackets when the two
  differ: `CMDR Star Trek (Star Trek Commander)`.
- Search matches the display name, the official name and the set code.
- Order and grouping don't change.
- The Matrix tab's sample label and the layout previews use the display name.

### Editing a name

- Every row has a pencil button (`Rename <display name>`), always visible, as
  touch screens have no hover. It sits outside the checkbox's label, so clicking
  it doesn't tick the set.
- It replaces the name with a text field holding the display name, focused and
  selected. Enter or leaving the field saves; Esc cancels. Switching to another
  window or browser tab neither saves nor closes it. After Enter or Esc, focus
  returns to the pencil, or goes to `<main>` if the row has disappeared (the new
  name no longer matches the search).
- A name is trimmed, runs of whitespace become one space, and it is at most 64
  characters (code points). Other control characters and lone surrogates are
  removed.
- Saving an empty name, or one equal to the default, removes the edit. Saving
  the official name of a set whose default differs is an edit.
- While the field holds characters that Classic's title font doesn't have (emoji,
  Chinese, Japanese, Korean), it warns "Some characters can't be printed on
  labels." The name can still be saved. A custom layout's font may have fewer or
  more characters; the warning doesn't look at it. The font's character list is
  `frontend/src/constants/labelCharacters.ts`, checked by the contract test.
- If the browser's storage refuses the write, the field stays open and shows the
  existing `STORAGE_ERROR` text.

### Edited names

- Only names the user edited are marked, with an icon after the name (text
  alternative "Edited name"). Built-in renames are not marked.
- An edited row also has a reset button (`Reset <display name>`), which returns
  to the default name. Focus then goes as after Enter.

### Filters panel

- A "Set names" card lists the edited sets, by display name, with the official
  name beside each and a reset button. With no edits it says how to rename a set;
  until the set list has loaded it says the renamed sets will appear then.
- "Reset all names" removes every edit, including edits of sets Scryfall no
  longer lists. It is separate from the filters' "Reset to defaults", which
  leaves names alone. That button moves next to the filter settings so the two
  can't be confused.
- Focus stays in the card after its resets: on the reset button that took the
  pressed one's place, else on the list's group.
- Edited names don't light the header's "filters modified" dot.

## Defaults

`frontend/src/constants/setNames.ts` holds the map, copied unchanged and keyed
by official name. `defaultSetName(set)` returns, in order:

1. the map's name;
2. for `set_type` `commander` and a name ending in ` Commander`: `CMDR ` plus
   the rest, cut at 64 characters;
3. the official name.

Map entries that the rule already produces are removed; a test checks that every
name in today's map still gives the same result. The rule covers Star Trek,
Reality Fracture, Marvel Super Heroes, Secrets of Strixhaven, Lorwyn Eclipsed,
Foundations and later sets. `Commander 2021`, `Fallout` and `Doctor Who` don't
match it and keep their names.

## Storage

`useSetNames` keeps `{ [setId]: name }` in localStorage under `set-names`,
following `useLabelLayouts`: each change starts from what storage holds, is
written before the state follows, and other tabs update through the `storage`
event. Invalid entries are dropped one by one when read. Only edits are stored,
so changed defaults reach everyone who didn't edit that set.

## Printing

- `printJob` adds `setNames`: `{ [setId]: displayName }` for the selected sets
  that the user edited, even to the official name, and those whose default
  differs from the official one. Sets view and Matrix only.
- Printing sets waits until the set list, which the names come from, has loaded;
  before that the PDF button explains this in a message.
- `generatePDF` sends it as the form field `set_names`, a JSON object, omitted
  when empty. The layout editor's PDF preview uses the same job.
- The backend parses it in `form_parsing.py`. It answers 400 for invalid JSON, a
  non-object, more than `MAX_INPUT_ITEMS` entries, an id longer than
  `MAX_ITEM_LENGTH`, or a name that is not a string, is blank, or is longer than
  `MAX_SET_NAME_INPUT_LENGTH` (64). Control characters and lone surrogates are
  removed. Names for sets not being printed are ignored.
- `build_label_items` puts the name on a copy of the set as `short_name`; the
  cached Scryfall set is never changed.
- `{short_name}` is the item's `short_name` when it has one, uncut: the layout
  fits it to the label. Without one it is the official name cut to
  `MAX_SET_NAME_LENGTH` (32), as today. `{name}` stays the official name.
- `MAX_REQUEST_BODY_BYTES` goes from 128 KB to 256 KB: 500 set ids and 500
  64-character names, plus a layout, can pass 128 KB.

`ABBREVIATION_MAP` and the `abbreviations` key of the `label-fields.json`
fixture are deleted, and the frontend's `layoutEngine/fields.ts` follows the
backend's `short_name` rule. The contract test checks that both sides agree on
the 64-character limit.

## Layout editor

The field `{short_name}` is labelled "Set name", as it is the name the list shows;
`{name}`, always Scryfall's, is labelled "Official set name".

## Release

Backend and frontend deploy separately. A new frontend with the old backend
prints the old built-in names and ignores edits. A new backend with an open old
tab prints official names, cut to 32 characters, until the tab is reloaded. Both
last minutes and need no compatibility code.

## Tests

- Backend: `set_names` parsing (valid and each 400), `short_name` on plain and
  matrix labels, the cached set unchanged, a PDF containing the sent name, a
  maximum-size request accepted. The Classic golden must not change.
- Frontend: default names (every old map entry, the rule, sets it must skip),
  `useSetNames` (save, reset, reset all, bad storage, failed write, other tabs),
  row editing (Enter, blur, Esc, empty, focus), search by both names, the
  Filters card, `printJob` and `generatePDF`.
- One Playwright journey: rename a set, reload, download, check `set_names`.

Docs to update: both `CLAUDE.md` files, and the About text in `index.html`.

## Out of scope

Renaming card types, sharing or exporting names (see issue #563), and editing
set codes.
