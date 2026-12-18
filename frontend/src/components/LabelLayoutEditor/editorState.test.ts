import { describe, expect, it } from 'vitest'
import {
  DUPLICATE_OFFSET,
  editorReducer,
  HISTORY_LIMIT,
  initEditorState,
  type EditorAction,
  type EditorState,
} from './editorState'
import type { TextBlock } from '../../types/labelLayout'
import { iconBlock, layoutOf, textBlock } from './testLayouts'

const a = textBlock({ id: 'a', x: 10, y: 10, w: 20, h: 20 })
const b = textBlock({ id: 'b', x: 50, y: 40, w: 30, h: 40 })
const c = iconBlock({ id: 'c', x: 70, y: 10, w: 20, h: 20 })

function run(state: EditorState, ...actions: EditorAction[]): EditorState {
  return actions.reduce(editorReducer, state)
}
const start = (selection: string[] = []) =>
  run(initEditorState(layoutOf([a, b, c])), { type: 'select', ids: selection })
const block = (state: EditorState, id: string) =>
  state.draft.blocks.find(x => x.id === id)! as TextBlock

describe('selection', () => {
  it('selects, adds to and toggles the selection', () => {
    let s = start()
    s = run(s, { type: 'select', ids: ['a'] })
    expect(s.selection).toEqual(['a'])
    s = run(s, { type: 'select', ids: ['b', 'a'], additive: true })
    expect(s.selection).toEqual(['a', 'b'])
    s = run(s, { type: 'toggleSelect', id: 'a' })
    expect(s.selection).toEqual(['b'])
    s = run(s, { type: 'toggleSelect', id: 'c' })
    expect(s.selection).toEqual(['b', 'c'])
  })

  it('ignores ids that are not blocks', () => {
    expect(run(start(), { type: 'select', ids: ['a', 'nope'] }).selection).toEqual(['a'])
  })

  it('does not change the history', () => {
    expect(run(start(), { type: 'select', ids: ['a'] }).past).toEqual([])
  })
})

describe('adding and removing', () => {
  it('adds a block on top and selects it', () => {
    const d = textBlock({ id: 'd' })
    const s = run(start(['a']), { type: 'add', block: d })
    expect(s.draft.blocks.map(x => x.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(s.selection).toEqual(['d'])
    expect(s.past).toHaveLength(1)
  })

  it('refuses a 41st block', () => {
    const many = Array.from({ length: 40 }, (_, i) => textBlock({ id: `x${i}` }))
    const s = initEditorState(layoutOf(many))
    expect(run(s, { type: 'add', block: textBlock({ id: 'new' }) })).toBe(s)
  })

  it('removes the selected blocks', () => {
    const s = run(start(['a', 'c']), { type: 'remove' })
    expect(s.draft.blocks.map(x => x.id)).toEqual(['b'])
    expect(s.selection).toEqual([])
  })

  it('duplicates the selection above everything, offset, and selects the copies', () => {
    const s = run(start(['a', 'b']), { type: 'duplicate' })
    expect(s.draft.blocks).toHaveLength(5)
    const [copyA, copyB] = s.draft.blocks.slice(3) as TextBlock[]
    expect(s.selection).toEqual([copyA.id, copyB.id])
    expect(new Set(s.draft.blocks.map(x => x.id)).size).toBe(5)
    expect(copyA.text).toBe(a.text)
    expect(copyA.x).toBeCloseTo(a.x + DUPLICATE_OFFSET)
    expect(copyA.y).toBeCloseTo(a.y + DUPLICATE_OFFSET)
    expect(copyB.x).toBeCloseTo(b.x + DUPLICATE_OFFSET)
  })
})

describe('editing', () => {
  it('patches a block', () => {
    const s = run(start(), { type: 'patch', id: 'a', patch: { text: '{code}', size: 12 } })
    expect(block(s, 'a')).toMatchObject({ text: '{code}', size: 12 })
    expect(s.past).toHaveLength(1)
  })

  it('ignores properties the block does not have', () => {
    const s = run(start(), { type: 'patch', id: 'c', patch: { text: '{code}' } })
    expect(block(s, 'c')).toEqual(c)
    expect(s.past).toEqual([])
  })

  it('does not record a patch that changes nothing', () => {
    const s = run(start(), { type: 'patch', id: 'a', patch: { size: a.size, showWhen: [] } })
    expect(s.past).toEqual([])
  })

  it('merges changes with the same key into one undo step', () => {
    const s = run(
      start(),
      { type: 'patch', id: 'a', patch: { text: '{c' + '}' }, mergeKey: 'text:a' },
      { type: 'patch', id: 'a', patch: { text: '{co' + 'de}' }, mergeKey: 'text:a' },
      { type: 'patch', id: 'a', patch: { size: 14 }, mergeKey: 'size:a' }
    )
    expect(s.past).toHaveLength(2)
    const undone = run(s, { type: 'undo' }, { type: 'undo' })
    expect(block(undone, 'a')).toEqual(a)
  })

  it('starts a new undo step after a selection change', () => {
    const s = run(
      start(),
      { type: 'patch', id: 'a', patch: { size: 11 }, mergeKey: 'size:a' },
      { type: 'select', ids: ['b'] },
      { type: 'patch', id: 'a', patch: { size: 12 }, mergeKey: 'size:a' }
    )
    expect(s.past).toHaveLength(2)
  })

  it('changes the layout name and gap', () => {
    const s = run(start(), { type: 'layout', patch: { name: 'Mine', gap: 3 } })
    expect(s.draft).toMatchObject({ name: 'Mine', gap: 3 })
    expect(run(s, { type: 'layout', patch: { gap: 3 } }).past).toHaveLength(1)
  })
})

describe('moving', () => {
  it('commits frames from a drag, clamped to the label', () => {
    const s = run(start(), {
      type: 'setFrames',
      frames: new Map([['a', { x: 95, y: 50, w: 20, h: 20 }]]),
    })
    expect(block(s, 'a')).toMatchObject({ x: 80, y: 50, w: 20, h: 20 })
  })

  it('does not move locked blocks', () => {
    const locked = initEditorState(layoutOf([{ ...a, locked: true }]))
    const moved = run(
      locked,
      { type: 'select', ids: ['a'] },
      { type: 'setFrames', frames: new Map([['a', { x: 50, y: 50, w: 20, h: 20 }]]) },
      { type: 'nudge', dx: 1, dy: 0 },
      { type: 'align', edge: 'right' }
    )
    expect(block(moved, 'a')).toMatchObject({ x: a.x, y: a.y })
    expect(moved.past).toEqual([])
  })

  it('ignores frame patches on a locked block but lets it be unlocked', () => {
    const locked = initEditorState(layoutOf([{ ...a, locked: true }]))
    const same = run(locked, { type: 'patch', id: 'a', patch: { x: 50, w: 40 } })
    expect(same).toBe(locked)
    const unlocked = run(locked, { type: 'patch', id: 'a', patch: { locked: false } })
    expect(block(unlocked, 'a').locked).toBe(false)
  })

  it('nudges the selection, as one undo step while repeating', () => {
    const s = run(
      start(['a', 'b']),
      { type: 'nudge', dx: 1, dy: 0 },
      { type: 'nudge', dx: 1, dy: -5 }
    )
    expect(block(s, 'a')).toMatchObject({ x: 12, y: 5 })
    expect(block(s, 'b')).toMatchObject({ x: 52, y: 35 })
    expect(s.past).toHaveLength(1)
  })

  it('stops a nudged selection as one at the edge', () => {
    const s = run(start(['a', 'b']), { type: 'nudge', dx: -15, dy: 0 })
    expect([block(s, 'a').x, block(s, 'b').x]).toEqual([0, 40])
  })

  it('aligns to a locked block in the selection', () => {
    const locked = initEditorState(layoutOf([a, { ...b, locked: true }, c]))
    const s = run(locked, { type: 'select', ids: ['a', 'b'] }, { type: 'align', edge: 'left' })
    expect([block(s, 'a').x, block(s, 'b').x]).toEqual([50, 50])
  })

  it('aligns and distributes the selection', () => {
    const aligned = run(start(['a', 'b']), { type: 'align', edge: 'left' })
    expect(block(aligned, 'b').x).toBe(10)
    const spread = run(start(['a', 'b', 'c']), { type: 'distribute', axis: 'x' })
    expect(block(spread, 'b').x).toBeCloseTo(35)
  })

  it('moves a block forward and backward in the stack', () => {
    const forward = run(start(['a']), { type: 'reorder', direction: 'forward' })
    expect(forward.draft.blocks.map(x => x.id)).toEqual(['b', 'a', 'c'])
    const back = run(start(['a']), { type: 'reorder', direction: 'backward' })
    expect(back).toEqual(start(['a']))
    const two = start(['a', 'b'])
    expect(run(two, { type: 'reorder', direction: 'forward' })).toBe(two)
  })
})

describe('history', () => {
  it('undoes and redoes', () => {
    const edited = run(start(['a']), { type: 'remove' })
    const undone = run(edited, { type: 'undo' })
    expect(undone.draft.blocks.map(x => x.id)).toEqual(['a', 'b', 'c'])
    expect(undone.future).toHaveLength(1)
    const redone = run(undone, { type: 'redo' })
    expect(redone.draft).toBe(edited.draft)
  })

  it('drops the redo steps on a new change', () => {
    const s = run(
      start(['a']),
      { type: 'remove' },
      { type: 'undo' },
      { type: 'select', ids: ['b'] },
      { type: 'remove' }
    )
    expect(s.future).toEqual([])
  })

  it('keeps at most HISTORY_LIMIT steps', () => {
    let s = start()
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      s = run(s, { type: 'patch', id: 'a', patch: { size: 5 + (i % 2) } })
    }
    expect(s.past).toHaveLength(HISTORY_LIMIT)
  })

  it('makes Reset undoable and Load a fresh start', () => {
    const edited = run(start(), { type: 'patch', id: 'a', patch: { size: 20 } })
    const reset = run(edited, { type: 'replace', layout: layoutOf([a, b, c]) })
    expect(block(reset, 'a').size).toBe(a.size)
    expect(block(run(reset, { type: 'undo' }), 'a').size).toBe(20)
    const loaded = run(edited, { type: 'load', layout: layoutOf([b]) })
    expect(loaded).toEqual(initEditorState(layoutOf([b])))
  })

  it('drops deleted blocks from the selection on undo', () => {
    const s = run(start(), { type: 'add', block: textBlock({ id: 'd' }) }, { type: 'undo' })
    expect(s.selection).toEqual([])
  })

  it('does nothing with an empty history', () => {
    const s = start()
    expect(run(s, { type: 'undo' })).toBe(s)
    expect(run(s, { type: 'redo' })).toBe(s)
  })
})

describe('rename', () => {
  it('renames the draft and its history without recording a step', () => {
    let s = start(['a'])
    s = run(s, { type: 'nudge', dx: 1, dy: 0 })
    s = run(s, { type: 'undo' }, { type: 'redo' })
    s = run(s, { type: 'undo' })
    const before = { past: s.past.length, future: s.future.length }
    s = run(s, { type: 'rename', name: 'Saved' })
    expect(s.draft.name).toBe('Saved')
    expect(s.past.every(l => l.name === 'Saved')).toBe(true)
    expect(s.future.every(l => l.name === 'Saved')).toBe(true)
    expect({ past: s.past.length, future: s.future.length }).toEqual(before)
  })
})

describe('rename and merging', () => {
  it('does not merge edits made before and after a rename', () => {
    const edit = (value: string): EditorAction => ({
      type: 'patch',
      id: 'a',
      patch: { text: value } as never,
      mergeKey: 'x:a',
    })
    let s = start(['a'])
    s = run(s, edit('one'), { type: 'rename', name: 'Saved' }, edit('two'))
    s = run(s, { type: 'undo' })
    expect(block(s, 'a')).toMatchObject({ text: 'one' })
  })
})
