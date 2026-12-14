import { typeScale } from '@dltech/atlas-ui/tokens'
import { Fragment, type ReactNode } from 'react'
import { Linking } from 'react-native'

import { Text, TextSpan } from '../text'
import { EFontFamily, EFontWeight, ETextTone, RELAXED_LEADING } from '../text-style'
import { withAlpha } from '../color'
import { useTheme } from '../use-theme'
import { useMdLinkPress } from './link-context'
import { EMdLinkTarget, mdLinkTargetOf, pressMdLink } from './link-press'
import { EMdSpan, type MdSpan } from './parse'
import { type IMarkdownSources } from './sources'
import type { IMarkdownSpeech, ISpeechSentence } from './speech'
import {
  INLINE_CODE_LEADING_PAD,
  INLINE_CODE_RADIUS,
  INLINE_CODE_TRAILING_PAD,
} from './inline-code-text'
import { INLINE_CODE_SCALE, type IInlineStyle, styles } from './styles'

export const Spans = ({
  spans,
  style,
  selectable,
  sources,
}: {
  spans: MdSpan[]
  style: IInlineStyle
  selectable: boolean
  sources?: IMarkdownSources | undefined
}): ReactNode => {
  const theme = useTheme()
  const onLinkPress = useMdLinkPress()
  return spans.map((span, index) => {
    const key = `${span.type}-${index}`
    if (span.type === EMdSpan.Text) return <TextSpan key={key}>{span.value}</TextSpan>
    if (span.type === EMdSpan.Image) {
      const rendered = sources?.image?.({ source: span.source, alt: span.alt })
      if (rendered !== undefined) return <Fragment key={key}>{rendered}</Fragment>
      return <TextSpan key={key}>{span.alt}</TextSpan>
    }
    if (span.type === EMdSpan.Math) {
      const rendered = sources?.math?.({ source: span.value, display: false })
      if (rendered !== undefined) return <Fragment key={key}>{rendered}</Fragment>
      const literal = `$$${span.value}$$`
      return <TextSpan key={key}>{literal}</TextSpan>
    }
    if (span.type === EMdSpan.Code) {
      return (
        <Text
          key={key}
          size={style.size}
          family={EFontFamily.Mono}
          color={theme.code}
          selectable={selectable}
          style={{
            backgroundColor: theme.codeBackground,
            borderRadius: INLINE_CODE_RADIUS,
            fontSize: typeScale[style.size].fontSize * INLINE_CODE_SCALE,
          }}
        >
          <InlineCodePad size={style.size} selectable={selectable}>
            {INLINE_CODE_LEADING_PAD}
          </InlineCodePad>
          {span.value}
          <InlineCodePad size={style.size} selectable={selectable}>
            {INLINE_CODE_TRAILING_PAD}
          </InlineCodePad>
        </Text>
      )
    }
    const children = (
      <Spans spans={span.children} style={style} selectable={selectable} sources={sources} />
    )
    if (span.type === EMdSpan.Strong) {
      return (
        <Text
          key={key}
          size={style.size}
          tone={style.tone}
          weight={EFontWeight.Semibold}
          selectable={selectable}
        >
          {children}
        </Text>
      )
    }
    if (span.type === EMdSpan.Em) {
      return (
        <Text
          key={key}
          size={style.size}
          tone={style.tone}
          weight={style.weight}
          selectable={selectable}
          style={styles.em}
        >
          {children}
        </Text>
      )
    }
    if (span.type === EMdSpan.Strike) {
      return (
        <Text
          key={key}
          size={style.size}
          tone={style.tone}
          weight={style.weight}
          selectable={selectable}
          style={styles.strike}
        >
          {children}
        </Text>
      )
    }
    if (span.type === EMdSpan.Link && span.captured === true) {
      const rendered = sources?.file?.({ source: span.href, children })
      if (rendered !== undefined) return <Fragment key={key}>{rendered}</Fragment>
      return <Fragment key={key}>{children}</Fragment>
    }
    const target = mdLinkTargetOf(span.href)
    const pressable =
      target === EMdLinkTarget.External ||
      (target === EMdLinkTarget.Local && onLinkPress !== undefined)
    if (!pressable) {
      return (
        <Text
          key={key}
          size={style.size}
          tone={style.tone}
          weight={style.weight}
          selectable={selectable}
        >
          {children}
        </Text>
      )
    }
    const handlePress = () => {
      pressMdLink({ href: span.href, onLinkPress, openExternal: openExternalUrl })
    }
    return (
      <Text
        key={key}
        size={style.size}
        tone={ETextTone.Link}
        weight={EFontWeight.Medium}
        accessibilityRole="link"
        selectable={selectable}
        onPress={handlePress}
      >
        {children}
      </Text>
    )
  })
}

const openExternalUrl = (href: string) => {
  void Linking.openURL(href).catch(() => undefined)
}

const InlineCodePad = ({
  size,
  selectable,
  children,
}: {
  size: IInlineStyle['size']
  selectable: boolean
  children: string
}) => (
  <Text size={size} family={EFontFamily.Sans} selectable={selectable}>
    {children}
  </Text>
)

export const Inline = ({
  spans,
  selectable,
  style,
  sources,
  speech,
  sentences,
}: {
  spans: MdSpan[]
  selectable: boolean
  style: IInlineStyle
  sources?: IMarkdownSources | undefined
  speech?: IMarkdownSpeech | undefined
  sentences?: readonly ISpeechSentence[] | undefined
}) => {
  const theme = useTheme()
  const body = (
    <Text
      size={style.size}
      tone={style.tone}
      weight={style.weight}
      leading={style.leading ?? RELAXED_LEADING}
      selectable={selectable}
      style={style.uppercase === true ? styles.uppercase : undefined}
    >
      <Spans spans={spans} style={style} selectable={selectable} sources={sources} />
    </Text>
  )
  if (speech === undefined || sentences === undefined || sentences.length === 0) return body
  return (
    <Text
      size={style.size}
      tone={style.tone}
      weight={style.weight}
      leading={style.leading ?? RELAXED_LEADING}
      selectable={selectable}
      style={style.uppercase === true ? styles.uppercase : undefined}
    >
      {sentences.map((sentence) => {
        const active = sentence.key === speech.activeKey
        const done = !active && speech.isDone(sentence.key)
        return (
          <Text
            key={sentence.key}
            selectable={selectable}
            onPress={() => speech.onPressKey(sentence.key)}
            style={[
              active ? { backgroundColor: withAlpha({ color: theme.primary, alpha: 0.18 }) } : null,
              done ? styles.spoken : null,
            ]}
          >
            <Spans spans={sentence.spans} style={style} selectable={selectable} sources={sources} />
          </Text>
        )
      })}
    </Text>
  )
}
