# Animation plans

From a motion audit of the frontend at commit `7d104cd` (2026-12-21). Each plan stands alone: any
agent can carry it out without the audit.

| # | Plan | Severity | Status |
|---|---|---|---|
| 001 | [Open matching groups once typing in search pauses](001-open-search-groups-after-a-pause.md) | HIGH | DONE (#551) |
| 002 | [Share one fold animation, and play it the first time a panel opens](002-one-fold-animation.md) | MEDIUM | DONE (#553) |
| 003 | [Switch every colour at once when the theme changes](003-switch-theme-at-once.md) | MEDIUM | DONE (#552) |
| 004 | [Give buttons press feedback and dialogs an entrance](004-press-feedback-and-dialog-entrance.md) | MEDIUM | DONE (#550) |

**Order**: 001, 002, 003, 004. Only 004 depends on another plan: 002 defines the `--ease-out` curve
it uses. 002, 003 and 004 all edit `frontend/src/index.css`, so do them one after another.

**Tested**: the code in all four plans was applied together to a scratch copy, where type-check,
lint, formatting, all tests and the production build passed. Behaviour was checked in Chrome with
the CPU slowed 4x. Pressing a button and dragging in the layout editor were checked the
same way. Not checked: a real phone, Safari and Firefox.

**Decisions**

- Search, Select All and Deselect All animate the groups (owner's choice, 2026-12-21).
- Search opens groups after a 500 ms pause, not after a minimum number of letters. It was 250 ms at
  first, which is shorter than the gap between letters at an average typing speed.
- Under `prefers-reduced-motion`, `index.css` turns all motion off. That is deliberate; no plan
  changes it.
