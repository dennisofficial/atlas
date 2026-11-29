import { AgentStack } from '../../../settings/behaviour/agent-stack'
import { ClassifierStack } from '../../../settings/behaviour/classifier-stack'
import { QualityStack } from '../../../settings/behaviour/quality-stack'
import { EResourceState } from '../../../settings/api-resource-state'
import { StatusRows } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'
import { useSettings } from '../../../settings/settings-provider'

const stateOf = (settings: ReturnType<typeof useSettings>): EResourceState => {
  if (settings.failed) return EResourceState.Failed
  return settings.ready ? EResourceState.Ready : EResourceState.Loading
}

export default function BehaviourScreen() {
  const settings = useSettings()
  const state = stateOf(settings)
  return (
    <SettingsScroll>
      {state === EResourceState.Ready ? (
        <>
          <AgentStack />
          <ClassifierStack />
          <QualityStack />
        </>
      ) : (
        <StatusRows state={state} onRetry={settings.reload} />
      )}
    </SettingsScroll>
  )
}
