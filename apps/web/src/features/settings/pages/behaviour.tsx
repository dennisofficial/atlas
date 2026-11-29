'use client'

import type { SettingChanges, SettingValues } from '@/lib/cloud-settings'
import { useCloudSettings } from '@/lib/cloud-settings'

import { QueryPage } from '../data/personal/query-boundary'
import { SaveStatus } from '../layout/save-status'
import { useAutosave } from '../layout/use-autosave'
import { AgentStack } from '../parts/behaviour/agent-stack'
import { ClassifierStack } from '../parts/behaviour/classifier-stack'
import { QualityStack } from '../parts/behaviour/quality-stack'
import { SettingsPage } from '../settings-layout'
import { BehaviourSkeleton } from '../skeletons/agent-skeletons'

const TITLE = 'Behaviour'

export function BehaviourPage() {
  const settings = useCloudSettings()
  return (
    <QueryPage query={settings.query} title={TITLE} skeleton={<BehaviourSkeleton />}>
      {(values) => <BehaviourEditor values={values} save={settings.save} />}
    </QueryPage>
  )
}

function BehaviourEditor({
  values,
  save,
}: {
  values: SettingValues
  save: (changes: SettingChanges) => Promise<void>
}) {
  const { status, run } = useAutosave()
  return (
    <SettingsPage actions={<SaveStatus status={status} />}>
      <AgentStack values={values} save={save} run={run} />
      <ClassifierStack values={values} save={save} run={run} status={status} />
      <QualityStack values={values} save={save} run={run} />
    </SettingsPage>
  )
}
