'use client'

import { RotateCcwIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import { CardRow } from '@dltech/atlas-ui/components/card'
import { EValueSourceState, type IValueSource } from '@dltech/atlas-client/settings'

import { ChoiceControl, type ChoiceOption, type EChoiceControl } from '../../layout/choice-control'
import { SaveStatus } from '../../layout/save-status'
import { useAutosave } from '../../layout/use-autosave'
import { usePendingValue } from '../../layout/use-pending-value'
import { SettingsSection } from '../../settings-layout'
import { SourceLabel } from './source-label'

export function LayeredChoiceSection({
  title,
  description,
  controlLabel,
  kind,
  options,
  savedKey,
  inheritedKey,
  source,
  onSave,
}: {
  title: string
  description: string
  controlLabel: string
  kind: EChoiceControl
  options: readonly ChoiceOption[]
  savedKey: string | null
  inheritedKey: string
  source: IValueSource
  onSave: (key: string | null) => Promise<unknown>
}) {
  const { status, run } = useAutosave()
  const { shown, hold, release } = usePendingValue(savedKey)
  const isSet = source.state === EValueSourceState.Set

  const handleSave = async (key: string | null) => {
    hold(key)
    if (!(await run(() => onSave(key)))) release()
  }

  return (
    <SettingsSection
      title={title}
      description={description}
      actions={
        <>
          <SaveStatus status={status} />
          <SourceLabel source={source} />
          {isSet ? (
            <Button variant="ghost" size="row" onClick={() => void handleSave(null)}>
              <RotateCcwIcon data-icon="inline-start" />
              Reset
            </Button>
          ) : null}
        </>
      }
    >
      {shown === null ? (
        <CardRow className="flex-row items-center justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-lg text-muted-foreground">{source.valueLabel}</span>
            <span className="text-xs text-muted-foreground">{source.detail}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => void handleSave(inheritedKey)}>
            Override
          </Button>
        </CardRow>
      ) : (
        <CardRow>
          <ChoiceControl
            kind={kind}
            options={options}
            value={shown}
            label={controlLabel}
            onChange={(next) => void handleSave(next)}
          />
          {isSet ? <span className="text-xs text-muted-foreground">{source.detail}</span> : null}
        </CardRow>
      )}
    </SettingsSection>
  )
}
