import { type IValueSource, valueSourceParamOf } from '@dltech/atlas-client/settings'
import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import { router } from 'expo-router'
import { Layers } from 'lucide-react-native'

export const SourceLabel = ({ title, source }: { title: string; source: IValueSource }) => {
  const handlePress = () =>
    router.push({
      pathname: '/settings/value-source',
      params: { chain: valueSourceParamOf({ title, source }) },
    })
  return (
    <Button
      label={source.label}
      icon={Layers}
      variant={EButtonVariant.Outline}
      size={EButtonSize.Sm}
      onPress={handlePress}
    />
  )
}
