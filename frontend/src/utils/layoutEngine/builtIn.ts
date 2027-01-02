import type { LabelGeometry, LabelLayout } from '../../types/labelLayout'
import { cardDividerLayout } from './cardDivider'
import { classicLayout } from './classic'

/** What labels print with while no saved layout is chosen: Classic, or Card divider on card sheets. */
export function builtInLayout(geometry: LabelGeometry): LabelLayout {
  return cardDividerLayout(geometry) ?? classicLayout(geometry)
}
