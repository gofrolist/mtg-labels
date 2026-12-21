# 003 — Switch every colour at once when the theme changes

- **Status**: DONE (#552)
- **Commit**: 7d104cd
- **Severity**: MEDIUM
- **Category**: Cohesion & tokens
- **Estimated scope**: 4 files (~20 lines)
- **Suggested PR title**: `fix(frontend): switch all colours at once when the theme changes`

## Problem

Elements change colour at different speeds when the theme switches. The body takes 300 ms, the app
root and everything with `transition-colors` 150 ms, and cards and group headers change at once.
Text colour is inherited, so its transitions also run one after another down the tree. Measured
with every group open and the CPU slowed 4x: group headers flipped at about 50 ms while their text
kept fading until about 300 ms, and one click started 481 transitions. In between, text is briefly
hard to read against its background.

```css
/* frontend/src/index.css:164-168 — current, in the body rule */
  background-color: var(--mtg-bg);
  color: var(--mtg-text);
  transition:
    background-color 0.3s ease,
    color 0.3s ease;
```

```tsx
/* frontend/src/App.tsx:267 — current */
    <div className="min-h-screen flex flex-col bg-mtg-bg text-mtg-text transition-colors">
```

```ts
/* frontend/src/hooks/useTheme.ts — current */
  // Apply theme to document
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])
```

## Target

The whole page changes colour in one frame. Hover transitions on buttons and rows stay as they are.

## Repo conventions to follow

- `index.html` holds a static copy of the app root's markup, and
  `frontend/src/__tests__/staticShell.test.tsx` fails if its classes differ from `App.tsx`. Change
  both together.
- Only `useTheme` writes the `dark` class after load.

## Steps

1. In `frontend/src/index.css`, delete the `transition` declaration (3 lines) from the `body` rule.
   Keep `background-color` and `color`.

2. In the same file, directly before the `/* Touch-friendly interactions */` comment (outside any
   `@layer`), add:

   ```css
   /* Set by useTheme while it swaps the theme, so every colour changes at once instead of each
      element fading at its own pace. */
   .theme-switching,
   .theme-switching *,
   .theme-switching *::before,
   .theme-switching *::after {
     transition: none !important;
   }
   ```

3. In `frontend/src/hooks/useTheme.ts`, replace the body of the "Apply theme to document" effect:

   ```ts
     useEffect(() => {
       const root = document.documentElement
       root.classList.add('theme-switching')
       root.classList.toggle('dark', theme === 'dark')
       // Reading a size makes the browser apply the new colours now, while transitions are off.
       void root.offsetHeight
       root.classList.remove('theme-switching')
     }, [theme])
   ```

   The `offsetHeight` line is needed: without it the browser sees only the end result, and
   everything fades again.

4. In `frontend/src/App.tsx:267` **and** on the matching `<div>` inside `#root` in
   `frontend/index.html`, change `bg-mtg-bg text-mtg-text transition-colors` to
   `bg-mtg-bg text-mtg-text`.

## Boundaries

- Do NOT remove `transition-colors` anywhere else: it drives hover feedback.
- Do NOT change the inline theme script in `index.html`. The Content-Security-Policy in
  `vercel.json` allows it by hash, so an edit would block it.
- Do NOT add a crossfade or a View Transition.
- If a step doesn't match the code you find, STOP and report instead of improvising.

## Verification

- **Mechanical**, in `frontend/`: `bun run lint`, `bun run format:check`, `bun run test` (including
  `staticShell.test.tsx`) and `bun run build` all pass.
- **Feel check**: run the app, click Select All so every group is open, then switch the theme.
  - Backgrounds, text and borders change together; no text lags behind.
  - In the browser console, run
    `let n = 0; document.addEventListener('transitionrun', () => n++)`, switch the theme by
    pressing the button with the keyboard (Tab to it, then Enter), and check that `n` is 0. With
    the mouse, the button's own hover transition can add a few.
  - Hovering a button or a row still fades its colour.
  - With no saved theme, changing the OS theme switches the page the same way.
- **Done when**: a switch starts no transitions, and the checks pass.
