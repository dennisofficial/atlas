'use client'

import { useState } from 'react'
import { providerLabelOf } from '@dltech/atlas-core'

import type { SettingChanges, SettingValues } from '@/lib/cloud-settings'
import { api, cloudCall } from '@/lib/api-client'

import {
  createApiKeyAccount,
  EAccountKind,
  replaceApiKey,
  type Account,
} from '../../data/personal/accounts-api'
import { errorMessageOf } from '../../data/personal/error-message'
import { QueryBody } from '../../data/personal/query-boundary'
import { useProviderAccounts } from '../../data/personal/provider-accounts-query'
import { usePendingSettings } from '../../data/personal/use-autosave-settings'
import { ESaveState, type AutosaveRun, type AutosaveStatus } from '../../layout/use-autosave'
import { SettingsStack } from '../../settings-layout'
import { ClassifierCard } from '../classifier/classifier-card'
import { ClassifierCredentialRow } from '../classifier/classifier-credential-row'
import {
  classifierAvailabilityIn,
  classifierChanges,
  classifierModelOf,
  classifierSettingsFrom,
  providerIdOf,
  type ClassifierTestLine,
} from '../classifier/classifier-copy'
import { ClassifierSkeleton } from './classifier-skeleton'

const TITLE = 'Classifier'
const DESCRIPTION =
  'One model answers the yes or no questions behind skill suggestion and the Jev code review. It is never your chat model.'

export function ClassifierStack({
  values,
  save,
  run,
  status,
}: {
  values: SettingValues
  save: (changes: SettingChanges) => Promise<void>
  run: AutosaveRun
  status: AutosaveStatus
}) {
  const accounts = useProviderAccounts()
  return (
    <SettingsStack title={TITLE} description={DESCRIPTION}>
      <QueryBody query={accounts} label={TITLE} skeleton={<ClassifierSkeleton />}>
        {(data) => (
          <ClassifierEditor
            values={values}
            save={save}
            run={run}
            saving={status.state === ESaveState.Saving}
            accounts={data.accounts}
            reloadAccounts={accounts.reload}
          />
        )}
      </QueryBody>
    </SettingsStack>
  )
}

function ClassifierEditor({
  values,
  save,
  run,
  saving,
  accounts,
  reloadAccounts,
}: {
  values: SettingValues
  save: (changes: SettingChanges) => Promise<void>
  run: AutosaveRun
  saving: boolean
  accounts: readonly Account[]
  reloadAccounts: () => void
}) {
  const { value, setValue } = usePendingSettings({
    values,
    fromValues: classifierSettingsFrom,
    toChanges: classifierChanges,
    save,
    run,
  })
  const [lastTest, setLastTest] = useState<ClassifierTestLine | null>(null)
  const [testing, setTesting] = useState(false)
  const stored = value.model
  const model = classifierModelOf(stored)
  const availability = classifierAvailabilityIn({ stored, accounts })
  const skillsSuggest = values.get('skills.suggest') !== false
  const qualityEnabled = values.get('quality.enabled') === true
  const providerLabel = model === undefined ? '' : (providerLabelOf(model.provider) ?? '')
  const existing =
    model === undefined
      ? undefined
      : accounts.find(
          (account) => account.provider === model.provider && account.kind === EAccountKind.ApiKey,
        )
  const planOnly =
    model !== undefined &&
    accounts.some(
      (account) => account.provider === model.provider && account.kind === EAccountKind.Oauth,
    )

  const handleTest = async () => {
    setTesting(true)
    try {
      setLastTest(await cloudCall(api.classifier.test.mutate()))
    } catch (error) {
      setLastTest({ ok: false, fault: 'unreachable', detail: errorMessageOf(error) })
    } finally {
      setTesting(false)
    }
  }
  const handleAddKey = async (apiKey: string): Promise<string | null> => {
    if (model === undefined) return 'Pick a classifier first.'
    try {
      await createApiKeyAccount({ provider: providerIdOf(model.provider), apiKey })
    } catch (error) {
      return errorMessageOf(error)
    }
    reloadAccounts()
    return null
  }
  const handleReplaceKey = async (apiKey: string): Promise<string | null> => {
    if (existing === undefined) return 'Pick a classifier first.'
    try {
      await replaceApiKey({ accountId: existing.id, apiKey })
    } catch (error) {
      return errorMessageOf(error)
    }
    reloadAccounts()
    return null
  }
  const credentialRow =
    model !== undefined && !availability.on ? (
      <ClassifierCredentialRow
        providerLabel={providerLabel}
        planOnly={planOnly}
        existing={existing === undefined ? null : { label: existing.label }}
        onAdd={handleAddKey}
        onReplace={handleReplaceKey}
      />
    ) : null

  return (
    <ClassifierCard
      stored={stored}
      accounts={accounts}
      lastTest={lastTest}
      skillsSuggest={skillsSuggest}
      qualityEnabled={qualityEnabled}
      saving={saving}
      testing={testing}
      credentialRow={credentialRow}
      onPickModel={(next) => setValue({ model: next })}
      onTest={() => void handleTest()}
    />
  )
}
