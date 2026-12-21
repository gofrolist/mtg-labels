# 001 — Open matching groups once typing in search pauses

- **Status**: DONE (#551)
- **Commit**: 7d104cd
- **Severity**: HIGH
- **Category**: Purpose & frequency
- **Estimated scope**: 2 hooks edited, 1 hook added, 1 test edited, 1 test added (~80 lines)
- **Suggested PR title**: `fix(frontend): open matching groups once typing in search pauses`

> **Changed in review (#551)**: until typing pauses, a group open for its selected set folded if the
> search hid that set. `useOpenGroups` now looks selected sets up in the unfiltered groups, which
> `useSetBrowser` passes in.

> **Changed after merging**: the pause is 500 ms, not the 250 ms below. Average typing leaves about
> 300 ms between letters, so 250 ms still opened the groups on the first one.

## Problem

The list of sets (and of card types) is a stack of collapsed groups. During a search every
matching group is shown open, and that happens on the **first letter**. Typing "a" animates 13
groups at once and grows the page from 1,251 to 3,615 px, although the user is still typing.
It also mounts 256 rows that the next letters throw away.

```ts
/* frontend/src/hooks/useOpenGroups.ts:11-14 — current */
  const openGroups = useMemo(() => {
    if (searchQuery.trim()) {
      return new Set(Object.keys(groupedSets))
    }
```

```ts
/* frontend/src/hooks/useTypeBrowser.ts — current */
  const searching = query.trim() !== ''
  ...
  const openGroups = useMemo(
    () => (searching ? new Set(Object.keys(filteredTypes)) : manualOpenGroups),
    [searching, filteredTypes, manualOpenGroups]
  )
```

## Target

- The list still **filters on every keystroke**, with no delay. So does the "(3 sets found)" count.
- The matching groups open, with their existing animation, once there has been no keystroke for
  **250 ms**.
- After that they stay open while the query is edited. They do not close and reopen.
- Clearing the search restores the previous groups at once, with the existing animation.

### Settled decisions (do not reopen)

- The owner wants search, **Select All** and **Deselect All** to animate the groups. Do not make
  any of them instant.
- The trigger is a pause, not a minimum number of letters: sets are also found by their short
  codes, so a minimum length would leave short searches closed.

## Repo conventions to follow

- One hook per file in `frontend/src/hooks/`, tests in `frontend/src/hooks/__tests__/`.
- State derived from a prop is reset during render, not in an effect. Exemplar:
  `frontend/src/hooks/useLazyPanel.ts` (`if (open && !mounted) setMounted(true)`).
- No semicolons, single quotes, 2 spaces, 100 columns.

## Steps

1. Create `frontend/src/hooks/useSearchSettled.ts`:

   ```ts
   import { useEffect, useState } from 'react'

   /** How long typing must pause before a search opens the groups it matched. */
   export const SEARCH_EXPAND_DELAY_MS = 250

   /**
    * True once typing in the search box has paused, then until the search is cleared.
    *
    * The list filters on every keystroke; only opening the matching groups waits for this, so
    * they open once, on what the user meant to type, and not on its first letter. Editing the
    * query afterwards leaves them open.
    */
   export function useSearchSettled(query: string): boolean {
     const searching = query.trim() !== ''
     const [settled, setSettled] = useState(false)
     if (!searching && settled) setSettled(false)

     useEffect(() => {
       if (!searching || settled) return
       const timer = setTimeout(() => setSettled(true), SEARCH_EXPAND_DELAY_MS)
       return () => clearTimeout(timer)
     }, [query, searching, settled])

     return searching && settled
   }
   ```

   `query` must stay in the dependency list: it is what restarts the timer on each keystroke.

2. In `frontend/src/hooks/useOpenGroups.ts`:
   - add `import { useSearchSettled } from './useSearchSettled'` after the `MTGSet` import;
   - after the `manualOpenGroups` state, add
     `const searchSettled = useSearchSettled(searchQuery)`;
   - change `if (searchQuery.trim()) {` to `if (searchSettled) {`;
   - in that `useMemo`'s dependency list, replace `searchQuery` with `searchSettled`.

3. In `frontend/src/hooks/useTypeBrowser.ts`:
   - add `import { useSearchSettled } from './useSearchSettled'` after the `grouping` import;
   - after `const searching = query.trim() !== ''`, add
     `const searchSettled = useSearchSettled(query)`;
   - in the `openGroups` memo only, replace `searching` with `searchSettled`, in the expression
     and in the dependency list. Leave the other uses of `searching` (in `toggleAll`) alone;
   - in the hook's comment, change "During a search every matching group is shown open, as on the
     Sets tab." to "Once typing in the search pauses, every matching group is shown open, as on
     the Sets tab."

4. In `frontend/src/hooks/__tests__/useTypeBrowser.test.ts`:
   - import `afterEach` from `vitest`, and
     `import { SEARCH_EXPAND_DELAY_MS } from '../useSearchSettled'`;
   - at the top of the `describe`, add `afterEach(() => { vi.useRealTimers() })`;
   - rename "shows every matching color open during a search, then restores the groups" to
     "opens every matching color once typing pauses, then restores the groups", and call
     `vi.useFakeTimers()` on its first line;
   - directly after `rerender({ query: 'creature' })`, add:

     ```ts
     expect(result.current.openGroups.size).toBe(0)
     act(() => {
       vi.advanceTimersByTime(SEARCH_EXPAND_DELAY_MS)
     })
     ```

5. Create `frontend/src/hooks/__tests__/useSearchSettled.test.ts`:

   ```ts
   import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
   import { renderHook, act } from '@testing-library/react'
   import { SEARCH_EXPAND_DELAY_MS, useSearchSettled } from '../useSearchSettled'

   const renderSearch = () =>
     renderHook(({ query }) => useSearchSettled(query), { initialProps: { query: '' } })
   const wait = (ms: number) =>
     act(() => {
       vi.advanceTimersByTime(ms)
     })

   describe('useSearchSettled', () => {
     beforeEach(() => {
       vi.useFakeTimers()
     })
     afterEach(() => {
       vi.useRealTimers()
     })

     it('waits for a pause in typing, counted from the last keystroke', () => {
       const { result, rerender } = renderSearch()
       rerender({ query: 'a' })
       wait(SEARCH_EXPAND_DELAY_MS - 1)
       rerender({ query: 'al' })
       wait(SEARCH_EXPAND_DELAY_MS - 1)
       expect(result.current).toBe(false)
       wait(1)
       expect(result.current).toBe(true)
     })

     it('stays settled while the query is edited', () => {
       const { result, rerender } = renderSearch()
       rerender({ query: 'alp' })
       wait(SEARCH_EXPAND_DELAY_MS)
       rerender({ query: 'al' })
       expect(result.current).toBe(true)
     })

     it('resets at once when the search is cleared, and waits again for the next one', () => {
       const { result, rerender } = renderSearch()
       rerender({ query: 'alp' })
       wait(SEARCH_EXPAND_DELAY_MS)
       rerender({ query: ' ' })
       expect(result.current).toBe(false)
       rerender({ query: 'b' })
       expect(result.current).toBe(false)
       wait(SEARCH_EXPAND_DELAY_MS)
       expect(result.current).toBe(true)
     })
   })
   ```

## Boundaries

- Do NOT delay the filtering itself, and do NOT touch `useDeferredValue` in `App.tsx`.
- Do NOT change `toggleAll`, `selectGroup` or `AccordionGroup.tsx`.
- Do NOT add dependencies.
- If a step doesn't match the code you find, STOP and report instead of improvising.

## Verification

- **Mechanical**, in `frontend/`: `bun run lint`, `bun run format:check`, `bun run test` and
  `bun run build` all pass.
- **Feel check**: use a production build, served with
  `bunx vite preview --port 5173` (the API accepts that origin). The dev server is slow enough to
  swallow a 200 ms animation when the CPU is throttled. Without a local backend, build with
  `VITE_API_BASE_URL=https://mtg-labels.fly.dev bun run build`.
  - Type "dominaria" at normal speed: groups disappear as you type, the ones left open once, after
    you stop.
  - Delete a few letters: the open groups stay open and more groups appear, already open.
  - Clear the search: the groups fold back.
  - Type a three-letter set code: its group opens after the same short pause.
  - Repeat on the Types tab with "creature".
  - If 250 ms feels early (groups open mid-word) or late, change only `SEARCH_EXPAND_DELAY_MS`,
    within 200–350.
- **Done when**: no group opens between keystrokes at normal typing speed, and the checks pass.
