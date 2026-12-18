/**
 * The layout editor's state: the draft layout, the selected blocks and the
 * undo/redo history. Every committed change (a finished drag, a property, an
 * added or deleted block) records the previous draft; a change that alters
 * nothing records nothing.
 */
import type { Block, IconBlock, LabelLayout, TextBlock } from '../../types/labelLayout'
import { LAYOUT_BOUNDS } from '../../utils/layoutValidation'
import {
  alignFrames,
  clampFrame,
  distributeFrames,
  frameOf,
  limitMove,
  newBlockId,
  sameFrame,
  type AlignEdge,
  type Frame,
  type Size,
} from './geometry'

export const HISTORY_LIMIT = 100
/** How far a duplicate sits from its original (points). */
export const DUPLICATE_OFFSET = 5

export interface EditorState {
  draft: LabelLayout
  selection: string[]
  past: LabelLayout[]
  future: LabelLayout[]
  /** The last change's merge key: a next change with the same key joins its undo step. */
  mergeKey: string | null
}

export type BlockPatch =
  Partial<Omit<TextBlock, 'id' | 'type'>> | Partial<Omit<IconBlock, 'id' | 'type'>>
export type LayoutPatch = Partial<Pick<LabelLayout, 'name' | 'gap'>>

export type EditorAction =
  | { type: 'load'; layout: LabelLayout }
  | { type: 'replace'; layout: LabelLayout }
  | { type: 'select'; ids: string[]; additive?: boolean }
  | { type: 'toggleSelect'; id: string }
  | { type: 'add'; block: Block }
  | { type: 'patch'; id: string; patch: BlockPatch; mergeKey?: string }
  | { type: 'setFrames'; frames: ReadonlyMap<string, Frame> }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'remove' }
  | { type: 'duplicate' }
  | { type: 'reorder'; direction: 'forward' | 'backward' }
  | { type: 'align'; edge: AlignEdge }
  | { type: 'distribute'; axis: 'x' | 'y' }
  | { type: 'layout'; patch: LayoutPatch; mergeKey?: string }
  | { type: 'rename'; name: string }
  | { type: 'undo' }
  | { type: 'redo' }

export function initEditorState(layout: LabelLayout): EditorState {
  return { draft: layout, selection: [], past: [], future: [], mergeKey: null }
}

/** `selection` without ids `draft` has no block for (the same array when none). */
function prune(selection: string[], draft: LabelLayout): string[] {
  const ids = new Set(draft.blocks.map(b => b.id))
  const kept = selection.filter(id => ids.has(id))
  return kept.length === selection.length ? selection : kept
}

function commit(
  state: EditorState,
  draft: LabelLayout,
  selection: string[] = state.selection,
  mergeKey: string | null = null
): EditorState {
  if (draft === state.draft) {
    if (selection === state.selection) return state
    return { ...state, selection: prune(selection, draft), mergeKey: null }
  }
  const merge = mergeKey !== null && mergeKey === state.mergeKey
  return {
    draft,
    selection: prune(selection, draft),
    past: merge ? state.past : [...state.past, state.draft].slice(-HISTORY_LIMIT),
    future: [],
    mergeKey,
  }
}

/** `draft` with `update` applied to each block: the same object when no block changed. */
function mapBlocks(draft: LabelLayout, update: (block: Block) => Block): LabelLayout {
  let changed = false
  const blocks = draft.blocks.map(block => {
    const next = update(block)
    if (next !== block) changed = true
    return next
  })
  return changed ? { ...draft, blocks } : draft
}

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** The block with the patch's properties it has; the same block when none changes. */
function patchBlock(block: Block, patch: BlockPatch): Block {
  const current = block as unknown as Record<string, unknown>
  // A locked block keeps its frame unless the same patch unlocks it.
  const frozen = block.locked && (patch as { locked?: boolean }).locked !== false
  let next: Record<string, unknown> | null = null
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'id' || key === 'type' || value === undefined) continue
    if (frozen && (key === 'x' || key === 'y' || key === 'w' || key === 'h')) continue
    if (!Object.prototype.hasOwnProperty.call(current, key)) continue
    if (sameValue(current[key], value)) continue
    next = { ...(next ?? current), [key]: value }
  }
  return next ? (next as unknown as Block) : block
}

function moveBlock(block: Block, frame: Frame, label: Size): Block {
  const clamped = clampFrame(frame, label)
  return sameFrame(clamped, frameOf(block)) ? block : { ...block, ...clamped }
}

function union(a: string[], b: string[]): string[] {
  return [...a, ...b.filter(id => !a.includes(id))]
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const { draft } = state
  const label: Size = { width: draft.width, height: draft.height }
  const selected = new Set(state.selection)
  switch (action.type) {
    case 'load':
      return initEditorState(action.layout)
    case 'rename': {
      // Not an edit: the name changes in the whole history, as when the layout was saved under it.
      const named = (layout: LabelLayout) => ({ ...layout, name: action.name })
      return {
        ...state,
        draft: named(draft),
        past: state.past.map(named),
        future: state.future.map(named),
        mergeKey: null,
      }
    }
    case 'replace':
      return commit(state, action.layout)
    case 'select':
      return commit(
        state,
        draft,
        prune(action.additive ? union(state.selection, action.ids) : action.ids, draft)
      )
    case 'toggleSelect':
      return commit(
        state,
        draft,
        selected.has(action.id)
          ? state.selection.filter(id => id !== action.id)
          : prune([...state.selection, action.id], draft)
      )
    case 'add':
      if (draft.blocks.length >= LAYOUT_BOUNDS.blocks.max) return state
      return commit(state, { ...draft, blocks: [...draft.blocks, action.block] }, [action.block.id])
    case 'patch':
      return commit(
        state,
        mapBlocks(draft, b => (b.id === action.id ? patchBlock(b, action.patch) : b)),
        state.selection,
        action.mergeKey ?? null
      )
    case 'setFrames':
      return commit(
        state,
        mapBlocks(draft, b => {
          const frame = action.frames.get(b.id)
          return frame && !b.locked ? moveBlock(b, frame, label) : b
        })
      )
    case 'nudge': {
      const movable = draft.blocks.filter(b => selected.has(b.id) && !b.locked)
      if (movable.length === 0) return state
      // The selection stops as one at the label's edge, so its blocks keep their places
      // relative to each other.
      const { dx, dy } = limitMove(movable.map(frameOf), action.dx, action.dy, label)
      return commit(
        state,
        mapBlocks(draft, b =>
          selected.has(b.id) && !b.locked
            ? moveBlock(b, { ...frameOf(b), x: b.x + dx, y: b.y + dy }, label)
            : b
        ),
        state.selection,
        'nudge'
      )
    }
    case 'remove':
      if (selected.size === 0) return state
      return commit(state, { ...draft, blocks: draft.blocks.filter(b => !selected.has(b.id)) }, [])
    case 'duplicate': {
      const originals = draft.blocks.filter(b => selected.has(b.id))
      if (originals.length === 0) return state
      if (draft.blocks.length + originals.length > LAYOUT_BOUNDS.blocks.max) return state
      const taken = draft.blocks.map(b => b.id)
      const copies = originals.map(original => {
        const id = newBlockId(taken)
        taken.push(id)
        const frame = clampFrame(
          {
            ...frameOf(original),
            x: original.x + DUPLICATE_OFFSET,
            y: original.y + DUPLICATE_OFFSET,
          },
          label
        )
        return { ...original, ...frame, id }
      })
      return commit(
        state,
        { ...draft, blocks: [...draft.blocks, ...copies] },
        copies.map(b => b.id)
      )
    }
    case 'reorder': {
      if (state.selection.length !== 1) return state
      const index = draft.blocks.findIndex(b => b.id === state.selection[0])
      const target = action.direction === 'forward' ? index + 1 : index - 1
      if (index < 0 || target < 0 || target >= draft.blocks.length) return state
      const blocks = [...draft.blocks]
      ;[blocks[index], blocks[target]] = [blocks[target], blocks[index]]
      return commit(state, { ...draft, blocks })
    }
    case 'align':
    case 'distribute': {
      const chosen = draft.blocks.filter(b => selected.has(b.id))
      const movable = chosen.filter(b => !b.locked)
      // Locked blocks stay put, so the others align to them.
      const anchors = chosen.length > 1 ? chosen.filter(b => b.locked).map(frameOf) : []
      const frames =
        action.type === 'align'
          ? alignFrames(movable.map(frameOf), action.edge, label, anchors)
          : distributeFrames(movable.map(frameOf), action.axis, label)
      const byId = new Map(movable.map((b, i) => [b.id, frames[i]]))
      return commit(
        state,
        mapBlocks(draft, b => {
          const frame = byId.get(b.id)
          return frame ? moveBlock(b, frame, label) : b
        })
      )
    }
    case 'layout': {
      const changed = (Object.keys(action.patch) as (keyof LayoutPatch)[]).some(
        key => action.patch[key] !== undefined && action.patch[key] !== draft[key]
      )
      return commit(
        state,
        changed ? { ...draft, ...action.patch } : draft,
        state.selection,
        action.mergeKey ?? null
      )
    }
    case 'undo': {
      if (state.past.length === 0) return state
      const previous = state.past[state.past.length - 1]
      return {
        draft: previous,
        selection: prune(state.selection, previous),
        past: state.past.slice(0, -1),
        future: [state.draft, ...state.future],
        mergeKey: null,
      }
    }
    case 'redo': {
      if (state.future.length === 0) return state
      const [next, ...rest] = state.future
      return {
        draft: next,
        selection: prune(state.selection, next),
        past: [...state.past, state.draft].slice(-HISTORY_LIMIT),
        future: rest,
        mergeKey: null,
      }
    }
  }
}
