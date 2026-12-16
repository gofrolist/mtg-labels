import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PlaceholdersInput } from './PlaceholdersInput'
import type { CustomTemplateDimensions } from '../../types'

const grid = (columns: number, rows: number): CustomTemplateDimensions => ({
  pageWidth: 8.5,
  pageHeight: 11,
  unit: 'in',
  marginLeft: 0,
  marginTop: 0,
  columns,
  rows,
  horizontalGap: 0,
  verticalGap: 0,
  labelWidth: 1,
  labelHeight: 1,
})

describe('PlaceholdersInput', () => {
  it('caps at one less than the preset page', () => {
    render(
      <PlaceholdersInput templateId="avery5160" placeholders={0} onPlaceholdersChange={() => {}} />
    )
    expect(screen.getByLabelText('Number of labels to skip (0 to 29)')).toBeInTheDocument()
  })

  it('caps a custom grid the way the stored value is capped', () => {
    // A grid being edited can hold 0 columns; the cap must not go negative.
    render(
      <PlaceholdersInput
        templateId={null}
        placeholders={0}
        onPlaceholdersChange={() => {}}
        customTemplate={grid(0, 5)}
        useCustomTemplate
      />
    )
    expect(screen.getByLabelText('Number of labels to skip (0 to 4)')).toBeInTheDocument()
  })
})
