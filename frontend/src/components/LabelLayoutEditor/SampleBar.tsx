import type { LayoutSample } from '../../types/labelLayout'
import { inputClasses } from '../TemplateCustomizer/NumField'
import { CheckboxField } from './controls'
import { ZOOMS, type Zoom } from './EditorCanvas'
import { SAMPLE_KINDS, type SampleKind } from './samples'

interface SampleBarProps {
  samples: LayoutSample[]
  sampleIndex: number
  onSampleChange: (index: number) => void
  kind: SampleKind
  onKindChange: (kind: SampleKind) => void
  showHidden: boolean
  onShowHiddenChange: (show: boolean) => void
  zoom: Zoom
  onZoomChange: (zoom: Zoom) => void
}

/** What the canvas shows: which set, as which kind of label, and how big. */
export function SampleBar({
  samples,
  sampleIndex,
  onSampleChange,
  kind,
  onKindChange,
  showHidden,
  onShowHiddenChange,
  zoom,
  onZoomChange,
}: SampleBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <select
        aria-label="Sample set"
        value={sampleIndex}
        disabled={kind === 'types'}
        onChange={e => onSampleChange(Number(e.target.value))}
        className={`${inputClasses} w-auto max-w-[260px]`}
      >
        {samples.map((sample, i) => (
          <option key={sample.id ?? `sample-${i}`} value={i}>
            {sample.item.name ?? 'Sample'}
          </option>
        ))}
      </select>
      <div role="radiogroup" aria-label="Label kind" className="flex flex-wrap">
        {SAMPLE_KINDS.map((option, i) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={kind === option.id}
            onClick={() => onKindChange(option.id)}
            className={`h-8 border border-mtg-border px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mtg-accent ${
              i === 0 ? 'rounded-l' : '-ml-px'
            } ${i === SAMPLE_KINDS.length - 1 ? 'rounded-r' : ''} ${
              kind === option.id
                ? 'bg-mtg-accent text-black'
                : 'text-mtg-text hover:bg-mtg-hover-bg'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <CheckboxField
        label="Show hidden blocks"
        checked={showHidden}
        onChange={onShowHiddenChange}
      />
      <select
        aria-label="Zoom"
        value={String(zoom)}
        onChange={e => onZoomChange(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
        className={`${inputClasses} w-auto`}
      >
        {ZOOMS.map(z => (
          <option key={String(z)} value={String(z)}>
            {z === 'fit' ? 'Fit' : `${z * 100}%`}
          </option>
        ))}
      </select>
    </div>
  )
}
