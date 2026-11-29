'use client'

import { Badge } from '@dltech/atlas-ui/components/badge'
import { CardRow } from '@dltech/atlas-ui/components/card'

import { ChoiceControl, type ChoiceOption, type EChoiceControl } from '../layout/choice-control'
import { SaveStatus } from '../layout/save-status'
import { useAutosave } from '../layout/use-autosave'
import { usePendingValue } from '../layout/use-pending-value'
import { SettingsSection } from '../settings-layout'

export function SandboxChoiceSection({
  title,
  description,
  controlLabel,
  kind,
  options,
  value,
  badge,
  onSave,
}: {
  title: string
  description: string
  controlLabel: string
  kind: EChoiceControl
  options: readonly ChoiceOption[]
  value: string
  badge: string
  onSave: (key: string) => Promise<unknown>
}) {
  const { status, run } = useAutosave()
  const { shown, hold, release } = usePendingValue(value)
  const handleChange = async (next: string) => {
    hold(next)
    if (!(await run(() => onSave(next)))) release()
  }
  return (
    <SettingsSection
      title={title}
      description={description}
      actions={
        <>
          <SaveStatus status={status} />
          <Badge variant="outline">{badge}</Badge>
        </>
      }
    >
      <CardRow>
        <ChoiceControl
          kind={kind}
          options={options}
          value={shown}
          label={controlLabel}
          onChange={(next) => void handleChange(next)}
        />
      </CardRow>
    </SettingsSection>
  )
}
