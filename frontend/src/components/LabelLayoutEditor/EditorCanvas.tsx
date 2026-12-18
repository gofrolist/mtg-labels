import { useEffect, useMemo, useRef, useState, type Dispatch } from 'react'
import Moveable, { type OnClickGroup, type OnRender, type OnRenderGroup } from 'react-moveable'
import Selecto from 'react-selecto'
import type { Block, LabelLayout } from '../../types/labelLayout'
import { iconSizes } from '../../utils/labelIcons'
import { planLabel } from '../../utils/layoutEngine/planner'
import { LabelRender } from '../LabelRender/LabelRender'
import type { EditorAction } from './editorState'
import { isPaletteField, paletteLabel, type PaletteFieldId } from './fieldCatalog'
import { FIELD_MIME } from './FieldPalette'
import { frameFromRect, pointIn, type Frame, type Point } from './geometry'
import type { SampleLabel } from './samples'

export type Zoom = 'fit' | number
// The zoom choices belong with the type they are values of.
// eslint-disable-next-line react-refresh/only-export-components
export const ZOOMS: Zoom[] = ['fit', 1, 1.5, 2, 3, 4]

// 100 % shows the label at its printed size: 96 CSS px per inch, 72 pt per inch.
const PX_PER_PT = 96 / 72
const FIT_PADDING = 48
const SNAP_DIRECTIONS = {
  left: true,
  top: true,
  right: true,
  bottom: true,
  center: true,
  middle: true,
}
const BOUNDS = { left: 0, top: 0, right: 0, bottom: 0, position: 'css' as const }

interface EditorCanvasProps {
  layout: LabelLayout
  selection: string[]
  dispatch: Dispatch<EditorAction>
  /** Label size in points. */
  width: number
  height: number
  sample: SampleLabel
  zoom: Zoom
  showHidden: boolean
  onDropField: (field: PaletteFieldId, at: Point) => void
}

const pct = (n: number) => `${n * 100}%`

/** A frame (points on a `width` × `height` label) placed in percent of the label. */
function frameStyle(f: Frame, width: number, height: number) {
  return {
    left: pct(f.x / width),
    top: pct(f.y / height),
    width: pct(f.w / width),
    height: pct(f.h / height),
  }
}

function caption(block: Block): string {
  return block.type === 'icon' ? paletteLabel(block.source) : block.text
}

/** The label being edited: the sample drawn as it prints, with a frame over each block. */
export function EditorCanvas({
  layout,
  selection,
  dispatch,
  width,
  height,
  sample,
  zoom,
  showHidden,
  onDropField,
}: EditorCanvasProps) {
  const [area, setArea] = useState<HTMLDivElement | null>(null)
  const [areaSize, setAreaSize] = useState({ width: 0, height: 0 })
  const [snap, setSnap] = useState(true)
  const surfaceRef = useRef<HTMLDivElement>(null)
  const moveableRef = useRef<Moveable>(null)
  const frames = useRef(new Map<string, HTMLDivElement>())
  // Touch and pen presses also send a mousedown, which must not select (or toggle) again.
  const pressedBy = useRef('mouse')

  useEffect(() => {
    if (!area || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) =>
      setAreaSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    )
    observer.observe(area)
    return () => observer.disconnect()
  }, [area])

  // Alt held: no snapping, for fine placement.
  useEffect(() => {
    const update = (e: KeyboardEvent) => setSnap(!e.altKey)
    const reset = () => setSnap(true)
    window.addEventListener('keydown', update)
    window.addEventListener('keyup', update)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', update)
      window.removeEventListener('keyup', update)
      window.removeEventListener('blur', reset)
    }
  }, [])

  const scale =
    zoom === 'fit'
      ? areaSize.width > 0
        ? Math.max(
            0.1,
            Math.min(
              (areaSize.width - FIT_PADDING) / width,
              (areaSize.height - FIT_PADDING) / height
            )
          )
        : PX_PER_PT
      : zoom * PX_PER_PT
  const labelPx = { width: width * scale, height: height * scale }

  const printed = useMemo(() => {
    const ops = planLabel(layout, width, height, sample.values, iconSizes(sample.icons))
    return new Set(ops.map(op => op.blockId))
  }, [layout, width, height, sample])

  // Functions, so the elements are looked up each time Moveable asks. Moveable calls them
  // during its own render, which can come before React attaches a frame's ref (a block added
  // and selected in one action) and fixes itself up in componentDidUpdate. A getter can also
  // return undefined for good (a selected block hidden for this sample has no frame); Moveable
  // drops falsy targets and guideline elements.
  // The cast is only for the types: Moveable's getter type does not allow undefined.
  const frameOf = (id: string) => () => frames.current.get(id) as HTMLDivElement
  const targets = useMemo(() => selection.map(frameOf), [selection])
  const guides = useMemo(
    () => layout.blocks.filter(b => !selection.includes(b.id)).map(b => frameOf(b.id)),
    [layout.blocks, selection]
  )
  const lockedSelected = layout.blocks.some(b => b.locked && selection.includes(b.id))
  // Moveable's group area takes every press in the group's box, and reports no click for a group
  // it can't drag. Presses go to the frames then (passDragArea below), see select().
  const lockedGroup = lockedSelected && selection.length > 1

  // Frames move when the layout or zoom changes: Moveable's box must follow.
  useEffect(() => {
    moveableRef.current?.updateRect()
  }, [layout, scale])

  /** Measure dragged frames, hand them back to React, and commit them. */
  const commit = (elements: (HTMLElement | SVGElement)[]) => {
    const surface = surfaceRef.current
    if (!surface) return
    const box = surface.getBoundingClientRect()
    const moved = new Map<string, Frame>()
    for (const element of elements) {
      const id = element.dataset.blockId
      if (!id) continue
      const frame = frameFromRect(element.getBoundingClientRect(), box, { width, height })
      element.style.transform = ''
      Object.assign(element.style, frameStyle(frame, width, height))
      moved.set(id, frame)
    }
    if (moved.size > 0) dispatch({ type: 'setFrames', frames: moved })
  }

  const select = (id: string, shiftKey: boolean, mouseDown?: MouseEvent) => {
    const selected = selection.includes(id)
    if (shiftKey) return dispatch({ type: 'toggleSelect', id })
    if (selected && !lockedGroup) return
    dispatch({ type: 'select', ids: [id] })
    // Start dragging in the same press, once Moveable has the new target. Moveable's drag ends on
    // the window's mouseup, so it gets the mousedown: cancelling a pointerdown would suppress that
    // mouseup and leave the block following the pointer. A press already released by the time
    // Moveable is ready was a click: it only selects.
    const moveable = moveableRef.current
    if (mouseDown && moveable) {
      let released = false
      const release = () => {
        released = true
      }
      window.addEventListener('mouseup', release, { capture: true, once: true })
      void moveable.waitToChangeTarget().then(() => {
        window.removeEventListener('mouseup', release, true)
        if (!released) moveable.dragStart(mouseDown)
      })
    }
  }

  /**
   * With 2+ targets Moveable's drag area covers the group's box above the frames, so a press
   * there never reaches a frame's onPointerDown. On release without a drag it reports
   * onClickGroup; its inputTarget is the element under the pointer once the area has stepped
   * aside (the frame, or the surface on empty space).
   */
  const clickInGroup = (e: OnClickGroup) => {
    const id = (e.inputTarget as Element).closest<HTMLElement>('.layout-block')?.dataset.blockId
    const shiftKey = Boolean((e.inputEvent as MouseEvent | undefined)?.shiftKey)
    if (id && shiftKey) dispatch({ type: 'toggleSelect', id })
    else if (id) dispatch({ type: 'select', ids: [id] })
    else if (!shiftKey) dispatch({ type: 'select', ids: [] })
  }

  return (
    <div
      ref={setArea}
      data-testid="canvas-area"
      // Focusable (but not tabbable) so a press on the canvas takes the focus from a button or a
      // field, which would keep the arrows and Delete from the selection. Done by hand, because
      // the drag libraries cancel the mousedown that would move it.
      tabIndex={-1}
      onPointerDownCapture={e => e.currentTarget.focus({ preventScroll: true })}
      className="relative flex outline-none h-full min-h-[240px] overflow-auto rounded border border-mtg-border bg-mtg-bg"
      onDragOver={e => {
        if (e.dataTransfer.types.includes(FIELD_MIME)) {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDrop={e => {
        const field = e.dataTransfer.getData(FIELD_MIME)
        const surface = surfaceRef.current
        if (!surface || !isPaletteField(field)) return
        e.preventDefault()
        onDropField(
          field,
          pointIn(e.clientX, e.clientY, surface.getBoundingClientRect(), { width, height })
        )
      }}
    >
      <div className="m-auto p-6">
        <div
          ref={surfaceRef}
          data-testid="label-surface"
          className="relative bg-white outline outline-1 outline-gray-300"
          style={labelPx}
          onPointerDown={e => {
            const target = e.target as Element
            if (!e.shiftKey && !target.closest('.layout-block, .moveable-control-box')) {
              dispatch({ type: 'select', ids: [] })
            }
          }}
        >
          <LabelRender
            layout={layout}
            width={width}
            height={height}
            values={sample.values}
            icons={sample.icons}
            scale={scale}
            className="pointer-events-none absolute inset-0"
          />
          {layout.blocks.map(block => {
            const shown = printed.has(block.id)
            if (!shown && !showHidden) return null
            const selected = selection.includes(block.id)
            const kind = block.type === 'icon' ? 'Icon' : 'Text'
            return (
              <div
                key={block.id}
                ref={element => {
                  if (element) frames.current.set(block.id, element)
                  else frames.current.delete(block.id)
                }}
                data-block-id={block.id}
                role="button"
                tabIndex={0}
                aria-pressed={selected}
                aria-label={`${kind} block: ${caption(block)}${shown ? '' : ' (hidden for this sample)'}`}
                className={`layout-block absolute box-border cursor-move border border-dashed focus-visible:outline-2 focus-visible:outline-mtg-accent ${
                  selected ? 'border-transparent' : 'border-sky-500/70'
                } ${shown ? '' : 'bg-sky-100/40 opacity-50'}`}
                style={frameStyle(block, width, height)}
                // A mouse selects (and starts dragging) on mousedown, see select(); touch and pen
                // presses select on pointerdown.
                onPointerDown={e => {
                  pressedBy.current = e.pointerType
                  if (e.pointerType !== 'mouse') select(block.id, e.shiftKey)
                }}
                onMouseDown={e => {
                  if (e.button === 0 && pressedBy.current === 'mouse') {
                    select(block.id, e.shiftKey, e.nativeEvent)
                  }
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    select(block.id, e.shiftKey)
                  }
                }}
              >
                {!shown && (
                  <span className="pointer-events-none absolute left-0.5 top-0 max-w-full truncate text-[10px] leading-tight text-sky-900">
                    {caption(block)}
                  </span>
                )}
              </div>
            )
          })}
          <Moveable
            ref={moveableRef}
            target={targets}
            draggable={!lockedSelected}
            resizable={!lockedSelected}
            passDragArea={lockedGroup}
            keepRatio={false}
            origin={false}
            throttleDrag={0}
            throttleResize={0}
            snappable={snap}
            snapThreshold={5}
            isDisplaySnapDigit={false}
            snapDirections={SNAP_DIRECTIONS}
            elementSnapDirections={SNAP_DIRECTIONS}
            elementGuidelines={guides}
            verticalGuidelines={[0, labelPx.width / 2, labelPx.width]}
            horizontalGuidelines={[0, labelPx.height / 2, labelPx.height]}
            bounds={BOUNDS}
            onRender={(e: OnRender) => {
              e.target.style.cssText += e.cssText
            }}
            onRenderGroup={(e: OnRenderGroup) => {
              for (const event of e.events) event.target.style.cssText += event.cssText
            }}
            onClickGroup={clickInGroup}
            onRenderEnd={e => {
              if (e.isDrag) commit([e.target])
            }}
            onRenderGroupEnd={e => {
              if (e.isDrag) commit(e.targets)
            }}
          />
        </div>
      </div>
      {area && (
        <Selecto
          container={area}
          dragContainer={area}
          selectableTargets={['.layout-block']}
          selectByClick={false}
          selectFromInside={false}
          hitRate={0}
          ratio={0}
          onDragStart={e => {
            const target = e.inputEvent.target as Element
            const moveable = moveableRef.current
            if (
              target.closest('.layout-block') ||
              (moveable && moveable.isMoveableElement(target))
            ) {
              e.stop()
            }
          }}
          onSelectEnd={e => {
            const ids = e.selected.flatMap(element => {
              const id = (element as HTMLElement).dataset.blockId
              return id ? [id] : []
            })
            if (ids.length > 0 || !e.inputEvent.shiftKey) {
              dispatch({ type: 'select', ids, additive: Boolean(e.inputEvent.shiftKey) })
            }
          }}
        />
      )}
    </div>
  )
}
