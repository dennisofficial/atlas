import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { UsageReportDto } from '@dltech/atlas-protocol'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'

import { KeyboardDock } from '../../layout/keyboard-dock'
import type { ContextMeter } from '../composer/context-reading'
import { ContextRing } from '../composer/context-ring'
import { ModelCard } from '../composer/model-card'
import { SessionModelControls } from './session-model-controls'
import type { AgentModelChoice } from './use-agent-model-choice'

export const AgentModelDock = ({
  card,
  model,
  context,
  usage,
  notice,
  onLayout,
}: {
  card: boolean
  model: AgentModelChoice | undefined
  context: ContextMeter | null
  usage: UsageReportDto | null
  notice: string | undefined
  onLayout: (event: LayoutChangeEvent) => void
}) => (
  <KeyboardDock overlay>
    <View onLayout={onLayout}>
      {card ? (
        <ModelCard notice={notice} trailing={<ContextRing context={context} usage={usage} />}>
          {model === undefined ? null : (
            <SessionModelControls
              model={model}
              tunable={model.tunable}
              fallbackLabel={model.label}
            />
          )}
        </ModelCard>
      ) : notice === undefined ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Destructive} style={styles.notice}>
          {notice}
        </Text>
      )}
    </View>
  </KeyboardDock>
)

const styles = StyleSheet.create({
  notice: {
    paddingHorizontal: space(4),
    paddingVertical: space(2),
  },
})
