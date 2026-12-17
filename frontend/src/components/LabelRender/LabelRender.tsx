import { useMemo } from 'react'
import type { IconSizes, LabelLayout, LabelValues } from '../../types/labelLayout'
import { planLabel } from '../../utils/layoutEngine/planner'
import type { LabelIcons } from '../../utils/labelIcons'

interface LabelRenderProps {
  layout: LabelLayout
  /** Label size in points. */
  width: number
  height: number
  values: LabelValues
  icons?: LabelIcons
  /** Pixels per point. */
  scale: number
  className?: string
}

/**
 * One label as the PDF prints it: the layout planned with the backend's rules
 * and drawn as SVG in points. Text is black, in the bundled fonts, without kerning
 * (the PDF has none); only what prints is drawn.
 */
export function LabelRender({
  layout,
  width,
  height,
  values,
  icons,
  scale,
  className,
}: LabelRenderProps) {
  const ops = useMemo(() => {
    const sizes: IconSizes = {}
    for (const [source, icon] of Object.entries(icons ?? {})) {
      if (icon) sizes[source as keyof IconSizes] = [icon.width, icon.height]
    }
    return planLabel(layout, width, height, values, sizes)
  }, [layout, width, height, values, icons])

  return (
    <svg
      role="img"
      aria-label="Label preview"
      width={width * scale}
      height={height * scale}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      // The PDF has no ligatures or synthetic styles: inherited CSS must not change glyphs.
      style={{ fontSynthesis: 'none', fontWeight: 'normal', fontStyle: 'normal' }}
    >
      {ops.map((op, i) =>
        op.kind === 'text' ? (
          <text
            key={`${op.blockId}-${i}`}
            x={op.x}
            y={op.baseline}
            fontFamily={op.font}
            fontSize={op.size}
            fill="#000"
            style={{ fontKerning: 'none', fontVariantLigatures: 'none', whiteSpace: 'pre' }}
          >
            {op.text}
          </text>
        ) : (
          <image
            key={`${op.blockId}-${i}`}
            href={icons?.[op.source]?.uri}
            x={op.x}
            y={op.y}
            width={op.w}
            height={op.h}
            preserveAspectRatio="none"
          />
        )
      )}
    </svg>
  )
}
