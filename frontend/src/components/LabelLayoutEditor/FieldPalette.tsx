import { useRef, type RefObject } from 'react'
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
  // The input focused when the press began. The press takes its focus (preventing that would
  // also stop the field from being dragged), and the insertion gives it back.
  const pressedInsert = useRef<InsertTarget>(null)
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
                  onMouseDown={() => {
                    pressedInsert.current = insertRef.current
                  }}
                  onKeyDown={() => {
                    pressedInsert.current = null
                  }}
                  onDragStart={e => {
                    pressedInsert.current = null
                    e.dataTransfer.setData(FIELD_MIME, field)
                    e.dataTransfer.effectAllowed = 'copy'
                  }}
                  onClick={() => {
                    const token = fieldToken(field)
                    const insert = pressedInsert.current ?? insertRef.current
                    pressedInsert.current = null
                    if (token && insert) insert(token)
                    else onAdd(field)
                  }}
                  className="rounded border border-mtg-border h-9 bg-mtg-input-bg px-2.5 text-sm text-mtg-text hover:bg-mtg-hover-bg cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent"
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
