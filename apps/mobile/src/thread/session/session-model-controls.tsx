import { EffortSelect } from '../../composer/effort-select'
import { FastToggle } from '../../composer/model-controls'
import { ModelSelect } from '../../composer/model-picker'
import type { SessionModelChoice } from './use-session-model-choice'

export const SessionModelControls = ({
  model,
  tunable = true,
  fallbackLabel,
}: {
  model: SessionModelChoice
  tunable?: boolean
  fallbackLabel?: string | undefined
}) => {
  const { selection } = model
  const tuned = tunable ? selection : null

  const handleEffort = (effort: string) => {
    if (selection === null) return
    void model.onSelect({ ...selection, effort })
  }

  const handleFast = (fast: boolean) => {
    if (selection === null) return
    void model.onSelect({ ...selection, fast })
  }

  return (
    <>
      <ModelSelect
        models={model.models}
        selection={selection}
        pinnedRef={model.pinnedRef}
        fallbackLabel={fallbackLabel}
        onSelect={model.onSelect}
      />
      {tuned === null || tuned.model.efforts.length === 0 ? null : (
        <EffortSelect selection={tuned} onChange={handleEffort} />
      )}
      {tuned?.model.fast ? <FastToggle selection={tuned} onToggle={handleFast} /> : null}
    </>
  )
}
