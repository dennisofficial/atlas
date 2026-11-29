'use client'

import { RotateCcwIcon } from 'lucide-react'
import { useState } from 'react'

import { VcpuSizeSelect } from '@dltech/atlas-ui/ai/vcpu-size-select'
import { Button } from '@dltech/atlas-ui/components/button'
import { CardRow } from '@dltech/atlas-ui/components/card'
import type { Agent37SizeOption } from '@dltech/atlas-wire/web'
import { EValueSourceState, type IValueSource } from '@dltech/atlas-client/settings'

import { UnsavedHint } from '@/features/project-settings/settings-layout'

import { SettingsCard, SettingsSection } from '../../settings-layout'
import { SourceLabel } from './source-label'

export function LayeredChoiceSection({
  title,
  description,
  controlLabel,
  controlId,
  options,
  savedKey,
  inheritedKey,
  source,
  onSave,
}: {
  title: string
  description: string
  controlLabel: string
  controlId: string
  options: readonly Agent37SizeOption[]
  savedKey: string | null
  inheritedKey: string
  source: IValueSource
  onSave: (key: string | null) => Promise<unknown>
}) {
  const [selected, setSelected] = useState(savedKey ?? inheritedKey)
  const [overriding, setOverriding] = useState(false)
  const [saving, setSaving] = useState(false)
  const isSet = source.state === EValueSourceState.Set
  const editing = isSet || overriding
  const dirty = overriding || (savedKey !== null && selected !== savedKey)

  const handleSave = async (key: string | null) => {
    setSaving(true)
    try {
      await onSave(key)
    } finally {
      setSaving(false)
    }
  }
  const handleCancel = () => {
    setOverriding(false)
    setSelected(inheritedKey)
  }

  return (
    <SettingsSection title={title} description={description}>
      <SettingsCard
        footer={
          editing ? (
            <>
              {overriding ? (
                <Button variant="ghost" size="sm" onClick={handleCancel}>
                  Cancel
                </Button>
              ) : (
                <UnsavedHint visible={dirty} />
              )}
              <Button
                size="sm"
                disabled={!dirty || saving}
                onClick={() => void handleSave(selected)}
              >
                Save
              </Button>
            </>
          ) : undefined
        }
      >
        <CardRow className="flex-row items-start justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            {editing ? (
              <div className="w-64">
                <VcpuSizeSelect
                  sizes={[]}
                  options={options}
                  value={selected}
                  onValueChange={setSelected}
                  aria-label={controlLabel}
                  id={controlId}
                />
              </div>
            ) : (
              <span className="text-lg text-muted-foreground">{source.valueLabel}</span>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <SourceLabel source={source} />
              <span>{source.detail}</span>
            </div>
          </div>
          {isSet ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => void handleSave(null)}
            >
              <RotateCcwIcon data-icon="inline-start" />
              Reset
            </Button>
          ) : null}
          {editing ? null : (
            <Button variant="outline" size="sm" onClick={() => setOverriding(true)}>
              Override
            </Button>
          )}
        </CardRow>
      </SettingsCard>
    </SettingsSection>
  )
}
