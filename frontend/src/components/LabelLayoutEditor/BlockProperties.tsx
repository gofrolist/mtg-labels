import type { Dispatch, RefObject } from 'react'
import type { TemplateMeasurementUnit } from '../../types'
import {
  ALIGNS,
  ICON_FIELD_IDS,
  TEXT_FIELD_IDS,
  VALIGNS,
  type Block,
  type Condition,
  type FieldId,
  type IconFieldId,
} from '../../types/labelLayout'
import { fromPoints, toPoints } from '../../utils/unitConversion'
import { LAYOUT_BOUNDS } from '../../utils/layoutValidation'
import {
  ButtonGroup,
  CheckboxField,
  IconButton,
  NumberField,
  SelectField,
  editorButtonClass,
} from './controls'
import type { BlockPatch, EditorAction } from './editorState'
import { FIELD_LABELS } from './fieldCatalog'
import type { InsertTarget } from './FieldPalette'
import { MIN_SIDE, clampFrame, frameOf, type Frame } from './geometry'
import { TextProperties } from './TextProperties'

const ALIGN_LABELS = { left: 'Left', center: 'Center', right: 'Right' } as const
const VALIGN_LABELS = { top: 'Top', middle: 'Middle', bottom: 'Bottom' } as const
const ALIGN_OPTIONS = ALIGNS.map(value => ({ value, label: ALIGN_LABELS[value] }))
const VALIGN_OPTIONS = VALIGNS.map(value => ({ value, label: VALIGN_LABELS[value] }))
const ICON_OPTIONS = ICON_FIELD_IDS.map(value => ({ value, label: FIELD_LABELS[value] }))
const FIELD_OPTIONS = [...TEXT_FIELD_IDS, ...ICON_FIELD_IDS].map(value => ({
  value,
  label: FIELD_LABELS[value],
}))
const PRESENT_OPTIONS = [
  { value: 'true', label: 'has a value' },
  { value: 'false', label: 'is empty' },
] as const

interface BlockPropertiesProps {
  block: Block
  index: number
  count: number
  dispatch: Dispatch<EditorAction>
  unit: TemplateMeasurementUnit
  labelWidth: number
  labelHeight: number
  insertRef: RefObject<InsertTarget>
}

/** Duplicate and delete the selection. */
export function BlockActions({ dispatch }: { dispatch: Dispatch<EditorAction> }) {
  return (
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
  )
}

export function BlockProperties({
  block,
  index,
  count,
  dispatch,
  unit,
  labelWidth,
  labelHeight,
  insertRef,
}: BlockPropertiesProps) {
  const patch = (changes: BlockPatch, key?: string) =>
    dispatch({
      type: 'patch',
      id: block.id,
      patch: changes,
      mergeKey: key ? `${key}:${block.id}` : undefined,
    })

  // Position and size in the template's unit; a frame that no longer fits is moved in.
  const places = unit === 'in' ? 1000 : 100
  const side = (key: keyof Frame) => (key === 'x' || key === 'w' ? labelWidth : labelHeight)
  const shown = (key: keyof Frame) =>
    Math.round(fromPoints(block[key] * side(key), unit) * places) / places
  // What a field accepts, rounded inward at the display precision so a value at a bound
  // survives clampFrame unchanged (and never overwrites what the user is typing).
  const inUnit = (fraction: number, key: keyof Frame) =>
    fromPoints(fraction * side(key), unit) * places
  const roundUp = (fraction: number, key: keyof Frame) =>
    Math.ceil(inUnit(fraction, key) - 1e-9) / places
  const roundDown = (fraction: number, key: keyof Frame) =>
    Math.floor(inUnit(fraction, key) + 1e-9) / places
  // The shown value rounds to nearest, so it can sit a step outside the inward-rounded
  // bounds; widen them to contain it, or a plain focus and blur would "clamp" the block.
  const bounds = (key: keyof Frame) => {
    const f = frameOf(block)
    const current = shown(key)
    const [lo, hi] =
      key === 'x'
        ? [0, roundDown(1 - f.w, key)]
        : key === 'y'
          ? [0, roundDown(1 - f.h, key)]
          : key === 'w'
            ? [roundUp(MIN_SIDE, key), roundDown(1 - f.x, key)]
            : [roundUp(MIN_SIDE, key), roundDown(1 - f.y, key)]
    return { min: Math.min(lo, current), max: Math.max(hi, current) }
  }
  const setFrame = (key: keyof Frame, value: number) =>
    patch(clampFrame({ ...frameOf(block), [key]: toPoints(value, unit) / side(key) }), key)

  const setConditions = (showWhen: Condition[]) => patch({ showWhen })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-mtg-text">
          {block.type === 'text' ? 'Text block' : 'Icon block'}
        </h3>
        <BlockActions dispatch={dispatch} />
      </div>

      {block.type === 'text' ? (
        <TextProperties block={block} dispatch={dispatch} insertRef={insertRef} />
      ) : (
        <SelectField<IconFieldId>
          label="Icon"
          value={block.source}
          options={ICON_OPTIONS}
          onChange={source => patch({ source })}
        />
      )}

      <ButtonGroup
        label="Align"
        value={block.align}
        options={ALIGN_OPTIONS}
        onChange={align => patch({ align })}
      />
      <ButtonGroup
        label="Vertical align"
        value={block.valign}
        options={VALIGN_OPTIONS}
        onChange={valign => patch({ valign })}
      />

      <div className="grid grid-cols-2 gap-2">
        {(['x', 'y', 'w', 'h'] as const).map(key => (
          <NumberField
            key={key}
            label={`${key.toUpperCase()} (${unit})`}
            value={shown(key)}
            {...bounds(key)}
            disabled={block.locked}
            step={unit === 'in' ? 0.01 : 0.5}
            onChange={value => setFrame(key, value)}
          />
        ))}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs text-mtg-text-muted">Show only when (all must hold)</legend>
        {block.showWhen.map((condition, i) => (
          <div key={i} className="flex items-end gap-1">
            <div className="min-w-0 flex-1">
              <SelectField<FieldId>
                label={`Condition ${i + 1} field`}
                value={condition.field}
                options={FIELD_OPTIONS}
                onChange={field =>
                  setConditions(block.showWhen.map((c, j) => (j === i ? { ...c, field } : c)))
                }
              />
            </div>
            <div className="w-28">
              <SelectField
                label={`Condition ${i + 1} test`}
                value={condition.present ? 'true' : 'false'}
                options={PRESENT_OPTIONS}
                onChange={value =>
                  setConditions(
                    block.showWhen.map((c, j) =>
                      j === i ? { ...c, present: value === 'true' } : c
                    )
                  )
                }
              />
            </div>
            <IconButton
              label={`Remove condition ${i + 1}`}
              onClick={() => setConditions(block.showWhen.filter((_, j) => j !== i))}
            >
              ×
            </IconButton>
          </div>
        ))}
        <button
          type="button"
          className={editorButtonClass}
          disabled={block.showWhen.length >= LAYOUT_BOUNDS.conditions}
          onClick={() => setConditions([...block.showWhen, { field: 'rarity', present: true }])}
        >
          Add condition
        </button>
      </fieldset>

      <CheckboxField
        label="Lock position"
        checked={block.locked}
        onChange={locked => patch({ locked })}
      />
      <div className="flex gap-1">
        <button
          type="button"
          className={editorButtonClass}
          disabled={index === count - 1}
          onClick={() => dispatch({ type: 'reorder', direction: 'forward' })}
        >
          Bring forward
        </button>
        <button
          type="button"
          className={editorButtonClass}
          disabled={index === 0}
          onClick={() => dispatch({ type: 'reorder', direction: 'backward' })}
        >
          Send backward
        </button>
      </div>
    </div>
  )
}
