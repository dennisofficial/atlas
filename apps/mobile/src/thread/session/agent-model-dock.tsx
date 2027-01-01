import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { UsageReportDto } from '@dltech/atlas-protocol'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'

import { KeyboardDock } from '../../layout/keyboard-dock'
import { Composer } from '../composer/composer'
import type { ContextMeter } from '../composer/context-reading'
import { ContextRing } from '../composer/context-ring'
import { ModelCard } from '../composer/model-card'
import { SessionModelControls } from './session-model-controls'
import type { AgentModelChoice } from './use-agent-model-choice'
import type { AgentComposer } from './use-agent-messages'

const PLACEHOLDER = 'Message this sub-agent…'

export const AgentModelDock = ({
  ready,
  composer,
  model,
  context,
  usage,
  notice,
  onLayout,
}: {
  ready: boolean
  composer: AgentComposer | undefined
  model: AgentModelChoice | undefined
  context: ContextMeter | null
  usage: UsageReportDto | null
  notice: string | undefined
  onLayout: (event: LayoutChangeEvent) => void
}) => {
  const ring = <ContextRing context={context} usage={usage} />
  const picker =
    model === undefined ? null : (
      <SessionModelControls model={model} tunable={model.tunable} fallbackLabel={model.label} />
    )
  return (
    <KeyboardDock overlay>
      <View onLayout={onLayout}>
        {!ready ? (
          notice === undefined ? null : (
            <Text size={ETextRole.Xs} tone={ETextTone.Destructive} style={styles.notice}>
              {notice}
            </Text>
          )
        ) : composer === undefined ? (
          <ModelCard notice={notice} trailing={ring}>
            {picker}
          </ModelCard>
        ) : (
          <Composer
            working={composer.working}
            onSend={composer.onSend}
            onStop={composer.onStop}
            restored={composer.restored}
            refusal={notice}
            placeholder={PLACEHOLDER}
            trailing={ring}
          >
            {picker}
          </Composer>
        )}
      </View>
    </KeyboardDock>
  )
}

const styles = StyleSheet.create({
  notice: {
    paddingHorizontal: space(4),
    paddingVertical: space(2),
  },
})
