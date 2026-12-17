import { describe, expect, it } from 'vitest'
import { iconFromUri, iconSizes, manaIcon, svgIntrinsicSize } from '../labelIcons'
import { svgDataUri } from '../../hooks/useSetIcons'

describe('svgIntrinsicSize', () => {
  it('reads the viewBox, then width and height', () => {
    expect(svgIntrinsicSize('<svg viewBox="0 0 54 100"></svg>')).toEqual([54, 100])
    expect(svgIntrinsicSize("<svg viewBox='-2 -2 30,20'></svg>")).toEqual([30, 20])
    expect(svgIntrinsicSize('<svg width="32px" height="16"></svg>')).toEqual([32, 16])
    expect(svgIntrinsicSize('<svg></svg>')).toBeNull()
  })
})

describe('iconFromUri', () => {
  it('sizes a data URI from its SVG', () => {
    expect(iconFromUri(svgDataUri('<svg viewBox="0 0 40 20"/>'))).toMatchObject({
      width: 40,
      height: 20,
    })
  })

  it('treats any other URI as square', () => {
    expect(iconFromUri('https://svgs.scryfall.io/sets/dsk.svg')).toEqual({
      uri: 'https://svgs.scryfall.io/sets/dsk.svg',
      width: 1,
      height: 1,
    })
  })
})

describe('manaIcon', () => {
  it('maps colours to the bundled symbols', () => {
    expect(manaIcon('Multicolor')).toEqual({
      uri: '/mana/mana_multicolor_PW.svg',
      width: 54,
      height: 100,
    })
    expect(manaIcon('White')).toEqual({ uri: '/mana/mana_white_W.svg', width: 100, height: 100 })
    expect(manaIcon('Purple')).toBeUndefined()
    expect(manaIcon('constructor')).toBeUndefined()
    expect(manaIcon('toString')).toBeUndefined()
  })
})

describe('iconSizes', () => {
  it('lists each icon that will print with its intrinsic size', () => {
    expect(
      iconSizes({
        set_symbol: { uri: 'a', width: 30, height: 20 },
        mana_symbol: { uri: 'b', width: 54, height: 100 },
      })
    ).toEqual({ set_symbol: [30, 20], mana_symbol: [54, 100] })
    expect(iconSizes(undefined)).toEqual({})
  })
})
