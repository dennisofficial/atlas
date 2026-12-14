import { space } from '@dltech/atlas-ui/tokens'
import { ChevronRight } from 'lucide-react-native'
import { useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import { withAlpha } from './color'
import { Icon } from './icon'
import { Text } from './text'
import { ETextRole, ETextTone } from './text-style'
import { useTheme } from './use-theme'

export enum ETraceStatus {
  Running = 'running',
  Error = 'error',
  Pending = 'pending',
}

const toneOf = (status: ETraceStatus | undefined): ETextTone =>
  status === ETraceStatus.Error ? ETextTone.Destructive : ETextTone.Muted

const trailingAt = (args: {
  trailing: ReactNode
  openable: boolean
  expanded: boolean
  color: string
}): ReactNode => {
  const chevron = args.openable ? (
    <View style={{ transform: [{ rotate: args.expanded ? '90deg' : '0deg' }] }}>
      <Icon icon={ChevronRight} color={args.color} size={16} />
    </View>
  ) : null
  if (args.trailing === undefined || args.trailing === null) return chevron ?? undefined
  return (
    <View style={styles.trailing}>
      {args.trailing}
      {chevron}
    </View>
  )
}

export const Trace = ({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) => <View style={[styles.trace, style]}>{children}</View>

export const TraceIcon = ({ children }: { children: ReactNode }) => (
  <View style={styles.icon}>{children}</View>
)

export const TraceLine = ({
  icon,
  title,
  titleLines = 1,
  description,
  status,
  meta,
  detail,
  trailing,
}: {
  icon?: ReactNode
  title: ReactNode
  titleLines?: number | undefined
  description?: string | undefined
  status?: ETraceStatus | undefined
  meta?: ReactNode
  detail?: ReactNode | undefined
  trailing?: ReactNode
}) => {
  const theme = useTheme()
  const head = (
    <>
      <Text
        size={ETextRole.Sm}
        tone={toneOf(status)}
        numberOfLines={titleLines}
        selectable
        style={styles.title}
      >
        {title}
      </Text>
      {description === undefined || description.length === 0 ? null : (
        <Text
          size={ETextRole.Sm}
          color={withAlpha({ color: theme.mutedForeground, alpha: 0.7 })}
          numberOfLines={1}
          selectable
          style={styles.description}
        >
          {description}
        </Text>
      )}
      {meta === undefined ? null : <View style={styles.meta}>{meta}</View>}
    </>
  )

  return (
    <View style={[styles.line, detail === undefined ? null : styles.lineDetail]}>
      {icon === undefined ? null : <TraceIcon>{icon}</TraceIcon>}
      {detail === undefined ? (
        head
      ) : (
        <View style={styles.body}>
          <View style={styles.head}>{head}</View>
          {detail}
        </View>
      )}
      {trailing === undefined ? null : <TraceIcon>{trailing}</TraceIcon>}
    </View>
  )
}

export const Step = ({
  icon,
  title,
  titleLines,
  description,
  status,
  meta,
  detail,
  defaultOpen,
  autoOpen,
  children,
  contentStyle,
  onPress,
  trailing,
}: {
  icon?: ReactNode
  title: ReactNode
  titleLines?: number | undefined
  description?: string | undefined
  status?: ETraceStatus | undefined
  meta?: ReactNode
  detail?: ReactNode | undefined
  trailing?: ReactNode
  defaultOpen?: boolean
  autoOpen?: boolean
  children?: ReactNode
  contentStyle?: StyleProp<ViewStyle>
  onPress?: (() => void) | undefined
}) => {
  const theme = useTheme()
  const [userOpen, setUserOpen] = useState<boolean | undefined>(undefined)
  const openable = children !== undefined && children !== null
  const pressable = openable || onPress !== undefined
  const expanded = userOpen ?? autoOpen ?? defaultOpen ?? false

  const handlePress = () => {
    if (onPress !== undefined) {
      onPress()
      return
    }
    if (openable) setUserOpen(!expanded)
  }

  const handleLongPress = () => {}

  const line = (
    <TraceLine
      icon={icon}
      title={title}
      titleLines={titleLines}
      description={description}
      status={status}
      meta={meta}
      detail={detail}
      trailing={trailingAt({ trailing, openable, expanded, color: theme.mutedForeground })}
    />
  )

  if (!pressable) return line

  return (
    <View style={styles.step}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={openable ? { expanded } : undefined}
        hitSlop={{ top: space(3), bottom: space(3) }}
        onLongPress={handleLongPress}
        onPress={handlePress}
      >
        {line}
      </Pressable>
      {expanded ? (
        <View style={[styles.content, { borderLeftColor: theme.border }, contentStyle]}>
          {children}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  trace: {
    gap: space(2),
    width: '100%',
  },
  step: {
    width: '100%',
  },
  line: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    maxWidth: '100%',
  },
  icon: {
    alignItems: 'center',
    height: 16,
    justifyContent: 'center',
    width: 16,
  },
  title: {
    flexShrink: 1,
  },
  lineDetail: {
    alignItems: 'flex-start',
  },
  body: {
    flexShrink: 1,
    gap: space(1),
  },
  head: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    maxWidth: '100%',
  },
  description: {
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  meta: {
    flexShrink: 0,
  },
  trailing: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
  content: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    gap: space(2),
    marginBottom: space(1),
    marginLeft: space(1.75),
    marginTop: space(2),
    paddingLeft: space(4),
    paddingRight: space(1),
  },
})
