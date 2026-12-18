import type { Dispatch, RefObject } from 'react'
import type { TemplateMeasurementUnit } from '../../types'
import type { LabelLayout } from '../../types/labelLayout'
import { LAYOUT_BOUNDS } from '../../utils/layoutValidation'
import { BlockProperties } from './BlockProperties'
import { NumberField, editorButtonClass } from './controls'
import type { EditorAction } from './editorState'
import type { InsertTarget } from './FieldPalette'
import type { AlignEdge } from './geometry'

interface PropertiesPanelProps {
  layout: LabelLayout
  selection: string[]
  dispatch: Dispatch<EditorAction>
  unit: TemplateMeasurementUnit
  /** Label size in points. */
  labelWidth: number
  labelHeight: number
  insertRef: RefObject<InsertTarget>
}

const EDGES: readonly { edge: AlignEdge; label: string }[] = [
  { edge: 'left', label: 'Align left edges' },
  { edge: 'center', label: 'Align centers' },
  { edge: 'right', label: 'Align right edges' },
  { edge: 'top', label: 'Align top edges' },
  { edge: 'middle', label: 'Align middles' },
  { edge: 'bottom', label: 'Align bottom edges' },
]

/** The right column: the selected block's properties, the selection's, or the layout's. */
export function PropertiesPanel({
  layout,
  selection,
  dispatch,
  unit,
  labelWidth,
  labelHeight,
  insertRef,
}: PropertiesPanelProps) {
  if (selection.length === 1) {
    const index = layout.blocks.findIndex(b => b.id === selection[0])
    if (index < 0) return null
    return (
      <BlockProperties
        // A new block gets fresh inputs (their drafts belong to one block).
        key={layout.blocks[index].id}
        block={layout.blocks[index]}
        index={index}
        count={layout.blocks.length}
        dispatch={dispatch}
        unit={unit}
        labelWidth={labelWidth}
        labelHeight={labelHeight}
        insertRef={insertRef}
      />
    )
  }

  if (selection.length > 1) {
    return (
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium text-mtg-text">{selection.length} blocks selected</h3>
        <div className="grid grid-cols-2 gap-1">
          {EDGES.map(({ edge, label }) => (
            <button
              key={edge}
              type="button"
              className={editorButtonClass}
              onClick={() => dispatch({ type: 'align', edge })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            className={editorButtonClass}
            disabled={selection.length < 3}
            onClick={() => dispatch({ type: 'distribute', axis: 'x' })}
          >
            Distribute horizontally
          </button>
          <button
            type="button"
            className={editorButtonClass}
            disabled={selection.length < 3}
            onClick={() => dispatch({ type: 'distribute', axis: 'y' })}
          >
            Distribute vertically
          </button>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            className={editorButtonClass}
            onClick={() => dispatch({ type: 'duplicate' })}
          >
            Duplicate
          </button>
          <button
            type="button"
            className={editorButtonClass}
            onClick={() => dispatch({ type: 'remove' })}
          >
            Delete
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-mtg-text-muted">
        Select a block to edit it, or drag a field from the left onto the label.
      </p>
      <NumberField
        label="Gap around blocks (pt)"
        value={layout.gap}
        min={LAYOUT_BOUNDS.gap.min}
        max={LAYOUT_BOUNDS.gap.max}
        onChange={gap => dispatch({ type: 'layout', patch: { gap }, mergeKey: 'gap' })}
      />
      <p className="text-xs text-mtg-text-muted">
        Text that flows around a block above it keeps this far from it.
      </p>
    </div>
  )
}
