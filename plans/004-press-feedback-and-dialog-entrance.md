# 004 — Give buttons press feedback and dialogs an entrance

- **Status**: DONE (#550)
- **Commit**: 7d104cd
- **Depends on**: 002 (defines `--ease-out`)
- **Severity**: MEDIUM (buttons), additive (dialogs)
- **Category**: Physicality & origin; missed opportunities
- **Estimated scope**: 1 CSS file, 3 components, 1 doc (~40 lines)
- **Suggested PR title**: `feat(frontend): add press feedback to buttons and an entrance to dialogs`

> **Changed in review (#550)**: the shrink moved a button's edge out from under the pointer, so clicks
> near the edge were lost. While a button is pressed, an `::after` keeps its full size clickable.

## Problem

**1. Buttons don't react to a press.** `.btn` has a hover colour and nothing for `:active`. Phones
have no hover, so a tap gives no sign until its result appears.

```css
/* frontend/src/index.css:81-86 — current */
  .btn {
    @apply inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded border border-mtg-border px-3 py-0 text-sm text-mtg-text transition-colors;
    @apply hover:bg-mtg-hover-bg disabled:cursor-not-allowed disabled:opacity-50;
    @apply focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent;
    @apply has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-mtg-accent;
  }
```

**2. Dialogs appear in a single frame.** It is most noticeable with the donate dialog, which opens
by itself when a PDF is ready.

```tsx
/* frontend/src/components/Modal/ModalFrame.tsx:39 — current */
      className={`fixed inset-0 z-[100] flex items-center justify-center overscroll-contain ${backdropClassName}`}
```

## Target

- A pressed button scales to `0.97` over `160ms var(--ease-out)`. Colours keep a 150 ms fade.
- Every dialog fades in over `200ms var(--ease-out)`. Small dialogs also grow from `scale: 0.97`.
- Dialogs still close at once.

### Constraints behind these values

- **The layout editor must only fade.** `EditorCanvas.tsx` measures blocks with
  `getBoundingClientRect`, which is wrong while an ancestor is scaled.
- **The entrance must stay well under 300 ms.** `PDFGenerator.tsx` starts the download 300 ms after
  the donate dialog renders, and a phone may leave the page then.
- **Joined button groups must not scale**: a gap would open between the segments.

## Repo conventions to follow

- Building blocks are classes in `@layer components` in `frontend/src/index.css`. Utilities win over
  them, which is how step 3 opts out.
- `MODAL_PANEL_CLASS` in `ModalFrame.tsx` is the shared panel class of the small dialogs.

## Steps

1. In `frontend/src/index.css`, in the first `@apply` of `.btn`, remove `transition-colors` (keep the
   semicolon). Add a `transition` at the end of the rule, and a press rule after it:

   ```css
       @apply has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-mtg-accent;
       transition:
         color 150ms ease,
         background-color 150ms ease,
         border-color 150ms ease,
         scale 160ms var(--ease-out);
     }
     @media (prefers-reduced-motion: no-preference) {
       .btn:active:not(:disabled, :has(:disabled)) {
         scale: 0.97;
       }
     }
   ```

   `:has(:disabled)` covers labels styled as buttons around a disabled input.

2. In the same file, directly before `.modal-title`, add:

   ```css
     /* A dialog's backdrop (which holds its panel) fades in. */
     .modal {
       transition: opacity 200ms var(--ease-out);
       @starting-style {
         opacity: 0;
       }
     }
     /* A dialog's panel that also grows a little. Not the layout editor's: its canvas measures the
        DOM, which must not be mid-scale. */
     .modal-panel {
       transition: scale 200ms var(--ease-out);
       @starting-style {
         scale: 0.97;
       }
     }
   ```

3. In `components/LabelLayoutEditor/controls.tsx`, in `ButtonGroup`, change
   `btn flex-auto rounded-none` to `btn flex-auto rounded-none active:scale-100`.

4. In `components/Modal/ModalFrame.tsx`, start the backdrop's class with `modal`
   (`modal fixed inset-0 …`), and start `MODAL_PANEL_CLASS` with `modal-panel`
   (`'modal-panel mx-4 w-full …'`).

5. In `components/TemplateCustomizer/FullPreviewDialog.tsx`, change `panelClassName="bg-mtg-bg …"`
   to `panelClassName="modal-panel bg-mtg-bg …"`.

6. In `frontend/CLAUDE.md`, at the end of the "Styling" paragraph, add: "`ModalFrame` fades every
   dialog in; `modal-panel` also scales its panel, which the layout editor must not use because its
   canvas measures the DOM."

## Boundaries

- Do NOT add `modal-panel` to `LabelLayoutEditor.tsx`.
- Do NOT animate closing: dialogs unmount on close, and `useModalDialog` restores focus then.
- Do NOT add press scaling to the tab switcher, checkbox rows or group headers.
- Do NOT add dependencies.
- If a step doesn't match the code you find, STOP and report instead of improvising.

## Verification

- **Mechanical**, in `frontend/`: `bun run lint`, `bun run format:check`, `bun run test` and
  `bun run build` all pass.
- **Feel check**: run the app.
  - Press and hold Select All: it shrinks slightly, and returns on release. A disabled PDF button
    does nothing.
  - In the layout editor, press a segment of a joined group (e.g. alignment): no gap opens.
  - Open Feedback and the enlarged page preview: they fade in and grow slightly from the centre.
  - Open the layout editor: it only fades. Drag a block **straight away**: it lands where it is
    dropped.
  - Generate a PDF on a real phone: the donate dialog is fully visible before the PDF opens.
  - With `prefers-reduced-motion: reduce`, buttons don't shrink and dialogs appear at once.
- **Done when**: all of the above hold and the checks pass.
