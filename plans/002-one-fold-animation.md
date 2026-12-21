# 002 — Share one fold animation, and play it the first time a panel opens

- **Status**: DONE (#553)
- **Commit**: 7d104cd
- **Severity**: MEDIUM
- **Category**: Cohesion & tokens
- **Estimated scope**: 1 CSS file, 5 components, 1 test, 1 doc (~40 lines)
- **Suggested PR title**: `fix(frontend): animate the Template and Filters panels the first time they open`

## Problem

**1. The first open snaps.** The Template and Filters panels load on first use, so they are first
rendered already open and there is nothing to transition from. The page jumps down by 540–650 px.
Every later open takes 200 ms.

```tsx
/* frontend/src/components/SetFilterCustomizer/SetFilterCustomizer.tsx:83-88 — current
   (TemplateCustomizer.tsx:192-196 is the same, without the id) */
      className="overflow-hidden grid transition-[grid-template-rows] duration-200 ease-out bg-mtg-card-bg border-b border-mtg-border"
      style={{ gridTemplateRows: isOpen ? '1fr' : '0fr' }}
      // The collapsed panel stays in the DOM (0fr) so it can animate open;
      // inert keeps its controls out of the tab order and accessibility tree.
      inert={!isOpen}
```

**2. The recipe is pasted four times**: the two panels, `AccordionGroup.tsx:50` and
`Layout/Header.tsx:149`. All use Tailwind's default `ease-out`, `cubic-bezier(0, 0, 0.2, 1)`,
which is weak for something that opens on a click.

## Target

One class in `frontend/src/index.css`, driven by the `inert` attribute all four already set:

```css
.disclosure {
  @apply grid overflow-hidden;
  grid-template-rows: 1fr;
  transition: grid-template-rows 200ms var(--ease-out);
}
.disclosure[inert] {
  grid-template-rows: 0fr;
}
.disclosure-enter {
  @starting-style {
    grid-template-rows: 0fr;
  }
}
```

with `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`. The icons that turn with a section use the same
curve and duration.

## Repo conventions to follow

- Building blocks are classes in `@layer components` in `frontend/src/index.css`; call sites add
  only layout. Exemplars: `.card`, `.skeleton`.
- Theme tokens live in the `@theme` block at the top of that file. Defining `--ease-out` there
  replaces Tailwind's value, so the `ease-out` utility follows it.
- Don't name the class `collapse`: Tailwind has a utility with that name.

## Steps

1. In `frontend/src/index.css`, at the end of the `@theme` block, after
   `--color-mtg-warning: var(--mtg-warning);`, add:

   ```css

     /* Stronger than Tailwind's: what opens or appears starts fast. */
     --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
   ```

2. In the same file, directly after the `.skeleton { … }` rule and still inside
   `@layer components`, add:

   ```css

     /* A section that folds away while it is `inert`. Holds one `min-h-0 overflow-hidden` child. */
     .disclosure {
       @apply grid overflow-hidden;
       grid-template-rows: 1fr;
       transition: grid-template-rows 200ms var(--ease-out);
     }
     .disclosure[inert] {
       grid-template-rows: 0fr;
     }
     /* For one that is first rendered already open: it unfolds then too. */
     .disclosure-enter {
       @starting-style {
         grid-template-rows: 0fr;
       }
     }
   ```

3. In both `components/TemplateCustomizer/TemplateCustomizer.tsx` and
   `components/SetFilterCustomizer/SetFilterCustomizer.tsx`, replace the `className`, the `style`
   and the comment shown under Problem with the lines below. Keep `inert={!isOpen}`, and the `id`
   on the Filters panel.

   ```tsx
         className="disclosure disclosure-enter bg-mtg-card-bg border-b border-mtg-border"
         // The collapsed panel stays in the DOM so it can animate open; inert folds it
         // and keeps its controls out of the tab order and accessibility tree.
   ```

4. In `components/AccordionGroup/AccordionGroup.tsx`, replace the collapsible `div`'s `className`
   and `style` with `className="disclosure"`, and shorten the comment above it to
   `{/* Collapsible content */}`. Keep `id`, `inert` and its comment. **Do not add
   `disclosure-enter` here**: groups that appear while a search is edited must appear already open.

5. In `components/Layout/Header.tsx`, replace the hamburger panel's `className` and `style` with
   `className="disclosure w-full lg:hidden"`. Keep `inert` and its comment.

6. Add `ease-out` after `duration-200` in two places: the Filters icon in
   `components/Layout/Header.tsx` (line 68), and `ChevronIcon` in `components/icons.tsx` (line 48).

7. In `components/SetFilterCustomizer/__tests__/SetFilterCustomizer.test.tsx`, rename the test
   "collapses to zero rows when isOpen is false" to "folds away when isOpen is false" and replace
   its `gridTemplateRows` assertion with:

   ```ts
       expect(collapsibleRoot).toHaveClass('disclosure')
       expect(collapsibleRoot).toHaveAttribute('inert')
   ```

8. In `frontend/CLAUDE.md`, in the "Styling" paragraph, change "`link` and `skeleton`." to
   "`link`, `skeleton` and `disclosure` (a section that folds while it is `inert`; add
   `disclosure-enter` if it can first render open)."

## Boundaries

- Do NOT remove or change any `inert` attribute, or the `min-h-0 overflow-hidden` child: the fold
  depends on both.
- Do NOT change `useLazyPanel.ts` or when panels load.
- Do NOT animate `height`, and do NOT add a motion library.
- If a step doesn't match the code you find, STOP and report instead of improvising.

## Verification

- **Mechanical**, in `frontend/`: `bun run lint`, `bun run format:check`, `bun run test` and
  `bun run build` all pass. `grep -rn "grid-template-rows\]" src --include='*.tsx'` finds nothing.
- **Feel check**: use a production build, served with `bunx vite preview --port 5173` (without a
  local backend, build with `VITE_API_BASE_URL=https://mtg-labels.fly.dev bun run build`).
  - Reload, then open Filters: it unfolds the first time, just as it does the second time. Same
    for Template.
  - Click a panel's button quickly several times: it reverses from where it is and never jumps.
  - Open and close a group, and the hamburger menu on a 390 px wide window.
  - In DevTools' Animations panel at 10%, the chevron finishes turning as the section finishes
    opening.
  - With `prefers-reduced-motion: reduce` (Rendering panel), sections open at once.
- **Done when**: the first and second opening of each panel look the same, and the checks pass.
