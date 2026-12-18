import { useRef, type Dispatch, type RefObject } from 'react'
import { FONT_IDS, OVERFLOWS, type TextBlock } from '../../types/labelLayout'
import { LAYOUT_BOUNDS } from '../../utils/layoutValidation'
import {
  CheckboxField,
  IconButton,
  NumberField,
  SelectField,
  TemplateInput,
  editorButtonClass,
} from './controls'
import type { BlockPatch, EditorAction } from './editorState'
import { FONT_LABELS, OVERFLOW_LABELS } from './fieldCatalog'
import type { InsertTarget } from './FieldPalette'

interface TextPropertiesProps {
  block: TextBlock
  dispatch: Dispatch<EditorAction>
  insertRef: RefObject<InsertTarget>
}

const FONT_OPTIONS = FONT_IDS.map(id => ({ value: id, label: FONT_LABELS[id] }))
const OVERFLOW_OPTIONS = OVERFLOWS.map(id => ({ value: id, label: OVERFLOW_LABELS[id] }))

function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function TextProperties({ block, dispatch, insertRef }: TextPropertiesProps) {
  // Typing in one field is one undo step: changes with the same key merge.
  const patch = (changes: BlockPatch, key?: string) =>
    dispatch({
      type: 'patch',
      id: block.id,
      patch: changes,
      mergeKey: key ? `${key}:${block.id}` : undefined,
    })
  const setFallbacks = (fallbacks: string[], key?: string) => patch({ fallbacks }, key)
  const { size } = LAYOUT_BOUNDS
  // The minimum size when the Size field got focus: typing "40" passes through "4", which must
  // not leave the minimum at 4.
  const minBeforeTyping = useRef<number | null>(null)

  return (
    <div className="flex flex-col gap-3">
      <TemplateInput
        label="Text"
        value={block.text}
        insertRef={insertRef}
        onChange={text => patch({ text }, 'text')}
      />
      <p className="text-xs text-mtg-text-muted">
        Click a field on the left to insert it. Dates take a format, like{' '}
        <code>{'{released:MMM yyyy}'}</code> (yyyy, yy, MMMM, MMM, MM, dd).
      </p>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs text-mtg-text-muted">
          Shorter versions (tried in order when the text doesn&apos;t fit)
        </legend>
        {block.fallbacks.map((fallback, i) => (
          <div key={i} className="flex items-end gap-1">
            <div className="min-w-0 flex-1">
              <TemplateInput
                label={`Fallback ${i + 1}`}
                value={fallback}
                insertRef={insertRef}
                onChange={value =>
                  setFallbacks(
                    block.fallbacks.map((f, j) => (j === i ? value : f)),
                    `fallback${i}`
                  )
                }
              />
            </div>
            <IconButton
              label={`Move fallback ${i + 1} up`}
              disabled={i === 0}
              onClick={() => setFallbacks(moved(block.fallbacks, i, i - 1))}
            >
              ↑
            </IconButton>
            <IconButton
              label={`Move fallback ${i + 1} down`}
              disabled={i === block.fallbacks.length - 1}
              onClick={() => setFallbacks(moved(block.fallbacks, i, i + 1))}
            >
              ↓
            </IconButton>
            <IconButton
              label={`Remove fallback ${i + 1}`}
              onClick={() => setFallbacks(block.fallbacks.filter((_, j) => j !== i))}
            >
              ×
            </IconButton>
          </div>
        ))}
        <button
          type="button"
          className={editorButtonClass}
          disabled={block.fallbacks.length >= LAYOUT_BOUNDS.fallbacks}
          onClick={() => setFallbacks([...block.fallbacks, block.text])}
        >
          Add fallback
        </button>
      </fieldset>

      <SelectField
        label="Font"
        value={block.font}
        options={FONT_OPTIONS}
        onChange={font => patch({ font })}
      />
      <div className="grid grid-cols-2 gap-2">
        <div
          onFocus={() => {
            minBeforeTyping.current = block.minSize
          }}
          onBlur={() => {
            minBeforeTyping.current = null
          }}
        >
          <NumberField
            label="Size (pt)"
            value={block.size}
            min={size.min}
            max={size.max}
            onChange={value => {
              const minSize = Math.min(minBeforeTyping.current ?? block.minSize, value)
              patch({ size: value, minSize }, 'size')
            }}
          />
        </div>
        <NumberField
          label="Min size (pt)"
          value={block.minSize}
          min={size.min}
          max={block.size}
          onChange={minSize => patch({ minSize }, 'minSize')}
        />
      </div>
      <SelectField
        label="When too long"
        value={block.overflow}
        options={OVERFLOW_OPTIONS}
        onChange={overflow => patch({ overflow })}
      />
      {block.overflow === 'wrap' && (
        <NumberField
          label="Line height"
          value={block.lineHeight}
          min={LAYOUT_BOUNDS.lineHeight.min}
          max={LAYOUT_BOUNDS.lineHeight.max}
          step={0.1}
          onChange={lineHeight => patch({ lineHeight }, 'lineHeight')}
        />
      )}
      <CheckboxField
        label="UPPERCASE"
        checked={block.uppercase}
        onChange={uppercase => patch({ uppercase })}
      />
      <CheckboxField
        label="Flow around blocks above"
        checked={block.avoid}
        onChange={avoid => patch({ avoid })}
      />
    </div>
  )
}
