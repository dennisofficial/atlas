import { decisionOptionsOf } from '@dltech/atlas-client/backlog'
import type { BacklogDecision } from '@dltech/atlas-core'
import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { PencilLine } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

export const OTHER_ANSWER_LABEL = 'Other answer'
export const RECOMMENDED_HINT = 'Recommended'

export const DecisionButtons = ({
  decision,
  picked,
  sending,
  onPick,
  onWrite,
}: {
  decision: BacklogDecision
  picked: string | null
  sending: boolean
  onPick: (option: string) => void
  onWrite: () => void
}) => (
  <View style={styles.buttons}>
    {decisionOptionsOf(decision).map((option) => {
      const recommended = option === decision.recommended
      return (
        <Button
          key={option}
          label={option}
          size={EButtonSize.Lg}
          wraps
          variant={recommended ? EButtonVariant.Default : EButtonVariant.Outline}
          {...(recommended ? { hint: RECOMMENDED_HINT } : {})}
          loading={sending && option === picked}
          disabled={sending}
          onPress={() => onPick(option)}
        />
      )
    })}
    <Button
      label={OTHER_ANSWER_LABEL}
      icon={PencilLine}
      size={EButtonSize.Lg}
      variant={EButtonVariant.Ghost}
      disabled={sending}
      onPress={onWrite}
    />
  </View>
)

const styles = StyleSheet.create({
  buttons: {
    gap: space(2),
  },
})
