import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'

export const DetailsEmpty = ({ text }: { text: string }) => (
  <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
    {text}
  </Text>
)
