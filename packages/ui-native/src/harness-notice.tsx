import { radius, space } from '@dltech/atlas-ui/tokens'
import { Bell, CircleAlert, CircleCheck, CircleX } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { NoticeMarkdown } from './notice-markdown'
import { Text } from './text'
import { EFontFamily, ETextRole, RELAXED_LEADING } from './text-style'
import { Spinner } from './spinner'
import { ETraceStatus, Step, Trace } from './trace'
import { useTheme } from './use-theme'

export enum EHarnessNoticeTone {
  Ok = 'ok',
  Failed = 'failed',
  Attention = 'attention',
  Quiet = 'quiet',
}

export const HarnessNotice = ({
  title,
  tone,
  body,
  markdown,
  emptyNote,
  meta,
  working = false,
}: {
  title: string
  tone: EHarnessNoticeTone
  body?: string | undefined
  markdown?: ((text: string) => ReactNode) | undefined
  emptyNote?: string | undefined
  meta?: ReactNode
  working?: boolean | undefined
}) => {
  const theme = useTheme()
  const hasBody = body !== undefined && body.trim().length > 0
  const color =
    tone === EHarnessNoticeTone.Failed
      ? theme.destructive
      : tone === EHarnessNoticeTone.Attention
        ? theme.warning
        : theme.mutedForeground
  const Icon = (() => {
    if (tone === EHarnessNoticeTone.Failed) return CircleX
    if (tone === EHarnessNoticeTone.Attention) return CircleAlert
    if (tone === EHarnessNoticeTone.Ok) return CircleCheck
    return Bell
  })()
  const status = (() => {
    if (working) return ETraceStatus.Running
    return tone === EHarnessNoticeTone.Failed ? ETraceStatus.Error : undefined
  })()
  return (
    <Trace>
      <Step
        icon={working ? <Spinner color={color} /> : <Icon size={16} color={color} />}
        title={title}
        status={status}
        meta={meta}
        {...(hasBody ? {} : emptyNote === undefined ? {} : { description: emptyNote })}
      >
        {!hasBody ? undefined : markdown !== undefined ? (
          <NoticeMarkdown label={title}>{markdown(body)}</NoticeMarkdown>
        ) : (
          <View style={[styles.mono, { backgroundColor: theme.muted }]}>
            <Text
              size={ETextRole.Xs}
              family={EFontFamily.Mono}
              leading={RELAXED_LEADING}
              selectable
            >
              {body}
            </Text>
          </View>
        )}
      </Step>
    </Trace>
  )
}

const styles = StyleSheet.create({
  mono: {
    borderRadius: radius(0.8),
    padding: space(2),
  },
})
