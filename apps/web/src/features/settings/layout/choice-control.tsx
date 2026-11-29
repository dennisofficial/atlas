'use client'

import {
  RadioGroup,
  RadioGroupSegment,
  RadioGroupTile,
} from '@dltech/atlas-ui/components/radio-group'

export enum EChoiceControl {
  Tiles = 'tiles',
  Segmented = 'segmented',
}

export type ChoiceOption = { value: string; label: string; detail?: string | undefined }

export function ChoiceControl({
  kind,
  options,
  value,
  label,
  disabled,
  onChange,
}: {
  kind: EChoiceControl
  options: readonly ChoiceOption[]
  value: string
  label: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  const handleValueChange = (next: unknown) => {
    if (typeof next === 'string') onChange(next)
  }
  if (kind === EChoiceControl.Segmented) {
    return (
      <RadioGroup
        layout="segmented"
        aria-label={label}
        value={value}
        disabled={disabled}
        onValueChange={handleValueChange}
      >
        {options.map((option) => (
          <RadioGroupSegment key={option.value} value={option.value}>
            {option.label}
          </RadioGroupSegment>
        ))}
      </RadioGroup>
    )
  }
  return (
    <RadioGroup
      layout="tiles"
      aria-label={label}
      value={value}
      disabled={disabled}
      onValueChange={handleValueChange}
    >
      {options.map((option) => (
        <RadioGroupTile key={option.value} value={option.value}>
          <span className="font-medium">{option.label}</span>
          {option.detail === undefined ? null : (
            <span className="text-xs text-muted-foreground">{option.detail}</span>
          )}
        </RadioGroupTile>
      ))}
    </RadioGroup>
  )
}
