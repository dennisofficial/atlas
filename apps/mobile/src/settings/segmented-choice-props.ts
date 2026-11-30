import type { ISelectOption } from './select-rows'

export type ISegmentedChoiceProps = {
  label: string
  value: string
  options: readonly ISelectOption[]
  onChange: (value: string) => void
}
