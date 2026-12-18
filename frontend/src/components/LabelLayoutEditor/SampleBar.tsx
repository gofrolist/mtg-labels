import type { LayoutSample } from '../../types/labelLayout'
import { fieldClasses } from '../TemplateCustomizer/NumField'
import { ButtonGroup, CheckboxField } from './controls'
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
        className={`${fieldClasses} max-w-[260px]`}
      >
        {samples.map((sample, i) => (
          <option key={sample.id ?? `sample-${i}`} value={i}>
            {sample.item.name ?? 'Sample'}
          </option>
        ))}
      </select>
      <div className="ml-auto flex items-center gap-3">
        <CheckboxField
          label="Show hidden blocks"
          checked={showHidden}
          onChange={onShowHiddenChange}
        />
        <select
          aria-label="Zoom"
          value={String(zoom)}
          onChange={e => onZoomChange(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
          className={fieldClasses}
        >
          {ZOOMS.map(z => (
            <option key={String(z)} value={String(z)}>
              {z === 'fit' ? 'Fit' : `${z * 100}%`}
            </option>
          ))}
        </select>
      </div>
      <ButtonGroup
        label="Label kind"
        hideLabel
        value={kind}
        options={SAMPLE_KINDS.map(option => ({ value: option.id, label: option.label }))}
        onChange={onKindChange}
      />
    </div>
  )
}
