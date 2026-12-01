import { Icon, useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { Circle, CircleAlert, CircleX, LoaderCircle } from 'lucide-react-native'

import { Spinning } from '../../sessions/status-icon'
import { ECrewGlyph } from './crew-model'

const SIZE = 14
const SETTLED_ALPHA = 0.6

export const CrewGlyph = ({ glyph }: { glyph: ECrewGlyph }) => {
  const theme = useTheme()
  if (glyph === ECrewGlyph.Working) {
    return (
      <Spinning>
        <Icon icon={LoaderCircle} color={theme.primary} size={SIZE} />
      </Spinning>
    )
  }
  if (glyph === ECrewGlyph.NeedsAttention) {
    return <Icon icon={CircleAlert} color={theme.warning} size={SIZE} />
  }
  if (glyph === ECrewGlyph.Failed)
    return <Icon icon={CircleX} color={theme.destructive} size={SIZE} />
  return (
    <Icon
      icon={Circle}
      color={withAlpha({ color: theme.mutedForeground, alpha: SETTLED_ALPHA })}
      size={SIZE}
    />
  )
}
