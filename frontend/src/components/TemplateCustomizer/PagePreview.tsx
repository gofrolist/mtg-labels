import type { CustomTemplateDimensions } from '../../types'
import { toPoints } from '../../utils/unitConversion'
import { clampGridAxis } from '../../utils/templateValidation'

interface PagePreviewProps {
  template: CustomTemplateDimensions
  fullscreen?: boolean
  /** When provided, scale preview to fit this container (width, height in px). */
  containerSize?: { width: number; height: number }
  /** Number of empty/skipped labels at the start of the page */
  placeholders?: number
}

export function PagePreview({
  template,
  fullscreen,
  containerSize,
  placeholders = 0,
}: PagePreviewProps) {
  const u = template.unit
  const pageW = toPoints(template.pageWidth, u)
  const pageH = toPoints(template.pageHeight, u)
  const leftMargin = toPoints(template.marginLeft, u)
  const topMargin = toPoints(template.marginTop, u)
  const labelW = toPoints(template.labelWidth, u)
  const labelH = toPoints(template.labelHeight, u)
  const hGap = toPoints(template.horizontalGap, u)
  const vGap = toPoints(template.verticalGap, u)
  // A grid being typed can briefly be 0 or 100000: draw at most the backend's
  // per-axis maximum so the preview never renders an unbounded number of cells.
  const columns = clampGridAxis(template.columns)
  const rows = clampGridAxis(template.rows)

  // Scale to fit container
  const maxWidth = fullscreen ? 500 : containerSize ? containerSize.width : 280
  const maxHeight = fullscreen ? 700 : containerSize ? containerSize.height : 400
  const scale = Math.min(maxWidth / pageW, maxHeight / pageH, fullscreen ? 2 : Infinity)

  const scaledW = pageW * scale
  const scaledH = pageH * scale

  const gridW = columns * labelW + (columns - 1) * hGap
  const gridH = rows * labelH + (rows - 1) * vGap

  const scaledLabelW = labelW * scale
  const scaledLabelH = labelH * scale
  const fontSize = Math.min(scaledLabelW, scaledLabelH) * 0.35
  const showNumbers = fontSize >= 5

  return (
    <div
      className="relative bg-white shadow-lg mx-auto"
      style={{ width: scaledW, height: scaledH }}
    >
      {/* Grid area */}
      <div
        className="absolute"
        style={{
          left: leftMargin * scale,
          top: topMargin * scale,
          width: gridW * scale,
          height: gridH * scale,
        }}
      >
        <div
          className="grid h-full w-full"
          style={{
            gridTemplateColumns: `repeat(${columns}, ${scaledLabelW}px)`,
            gridTemplateRows: `repeat(${rows}, ${scaledLabelH}px)`,
            columnGap: hGap * scale,
            rowGap: vGap * scale,
          }}
        >
          {Array.from({ length: columns * rows }).map((_, i) => {
            const isEmpty = i < placeholders
            return (
              <div
                key={i}
                className={`border border-dashed flex items-center justify-center overflow-hidden ${
                  isEmpty ? 'border-gray-400 bg-gray-200' : 'border-gray-300 bg-mtg-accent/10'
                }`}
              >
                {showNumbers && (
                  <span
                    className={`select-none ${isEmpty ? 'text-gray-400' : 'text-gray-500'}`}
                    style={{ fontSize: Math.max(fontSize, 6) }}
                  >
                    {isEmpty ? '-' : i + 1 - placeholders}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
