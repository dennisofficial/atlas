import {
  type IMarkdownSources,
  Bubble,
  EFontFamily,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  type IRenderDiagramArgs,
  Markdown,
  Text,
  TextSpan,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { ESpeechClip } from '@dltech/atlas-core'
import { Terminal } from 'lucide-react-native'
import { type ElementRef, useCallback, useEffect, useMemo, useRef } from 'react'
import { StyleSheet, View } from 'react-native'

import { copyCode } from '../../clipboard/copy-code'
import { useSessionFileLinkPress } from '../links/use-session-file-link-press'
import { ownsSessionFileLinks } from '../links/session-file-link-owner'
import { DiagramCard } from '../diagrams/diagram-card'
import { hasCodeFence } from '../diagrams/diagram-layout'
import type {
  EMessageAction,
  MessageActionHandlers,
  QueuedMessageActions,
} from '../message-actions'
import { capturedReferencesOf } from '../captured-references'
import { MathSource, MathView } from '../math/math-view'
import { markdownImageKeyOf } from '../photos/gallery'
import {
  EMessageAuthor,
  senderLabelOf,
  type CommandRow,
  type MessageRow,
  type SessionNameOf,
} from '../rows'
import { ContentBoundary } from './content-boundary'
import { InboundBubble } from './inbound-bubble'
import { ImageNotAvailable, MarkdownImage } from './markdown-image'
import { isRemoteImageSource } from './markdown-image-frame'
import { AttachmentRow } from './message-attachments'
import { MessageRowFooter } from './message-footer'
import { useAttachmentOpen } from './use-attachment-open'
import { useAttachmentSources } from './use-attachment-sources'
import { useSpeechFollowRequest } from '../speech/speech-follow-context'
import { useSpeech } from '../speech/speech-provider'
import { EReadAloudGlyph } from '../speech/read-aloud-glyph'
import { useMessageActions } from './use-message-actions'

const NO_ACTIONS: readonly EMessageAction[] = []

const ignoreAction = () => undefined

const renderDiagram = ({ source, closed }: IRenderDiagramArgs) => (
  <DiagramCard source={source} closed={closed} />
)

const splitOf = (text: string): { name: string; argument: string } => {
  const at = text.indexOf(' ')
  return at === -1
    ? { name: text, argument: '' }
    : { name: text.slice(0, at), argument: text.slice(at) }
}

const CommandMessage = ({ command, at }: { command: CommandRow; at: string | undefined }) => {
  const theme = useTheme()
  const { name, argument } = splitOf(command.text)
  return (
    <View style={styles.you}>
      <View style={styles.command}>
        <Icon icon={Terminal} color={theme.mutedForeground} size={14} />
        <Text size={ETextRole.Sm} style={styles.commandText}>
          <Text
            size={ETextRole.Sm}
            family={EFontFamily.Mono}
            weight={EFontWeight.Medium}
            tone={ETextTone.Primary}
          >
            {name}
          </Text>
          {argument}
        </Text>
      </View>
      <MessageRowFooter
        at={at}
        align="end"
        actions={NO_ACTIONS}
        copied={false}
        onAction={ignoreAction}
      />
    </View>
  )
}

export const MessageRowView = ({
  row,
  threadId,
  sessionId,
  sessionNameOf,
  queuedLabel,
  queuedActions,
  messageActions,
}: {
  row: MessageRow
  threadId: string | undefined
  sessionId: string | undefined
  sessionNameOf?: SessionNameOf | undefined
  queuedLabel?: string | undefined
  queuedActions?: QueuedMessageActions | undefined
  messageActions?: MessageActionHandlers | undefined
}) => {
  const speech = useSpeech()
  const follow = useSpeechFollowRequest()
  const messageNodeRef = useRef<ElementRef<typeof View>>(null)
  const readAloud = speech?.available === true && row.author === EMessageAuthor.Atlas
  const activeKey = speech?.activeKey ?? null
  const playing = speech?.state.playing === true
  const followRef = useRef(follow)
  followRef.current = follow
  const speechRef = useRef(speech)
  speechRef.current = speech
  useEffect(() => {
    const current = speechRef.current
    const request = followRef.current
    if (request === undefined || current === undefined) return
    if (current.activeMessageId !== row.id || !current.state.playing) return
    const count = current.state.segments.length
    const focusFraction = count === 0 ? 0 : (current.state.index + 0.5) / count
    request({ node: messageNodeRef.current, messageId: row.id, focusFraction })
  }, [row.id, activeKey, playing])
  const readAloudGlyph = (): EReadAloudGlyph => {
    if (speech === undefined || speech.activeMessageId !== row.id) return EReadAloudGlyph.Idle
    if (speech.state.clips[speech.state.index] === ESpeechClip.Loading)
      return EReadAloudGlyph.Loading
    return speech.state.playing ? EReadAloudGlyph.Playing : EReadAloudGlyph.Paused
  }
  const handleReadAloud = useCallback(() => {
    speech?.open({ messageId: row.id, markdown: row.text })
  }, [speech, row.id, row.text])
  const { actions, copied, handleAction } = useMessageActions({
    row,
    queued: queuedLabel !== undefined,
    handlers: messageActions,
    queuedActions,
    readAloud,
    onReadAloud: speech === undefined ? undefined : handleReadAloud,
  })
  const speechMarkdown = speech?.markdownFor(row.id)
  const sources = useAttachmentSources({ threadId, sessionId, attachments: row.attachments })
  const fileLinkPress = useSessionFileLinkPress({ sessionId })
  const theme = useTheme()
  const { bySource, standalone } = useMemo(
    () => capturedReferencesOf({ attachments: row.attachments, sources }),
    [row.attachments, sources],
  )
  const { open, openImage } = useAttachmentOpen({ threadId, attachments: row.attachments })
  const markdownSources = useMemo<IMarkdownSources>(
    () => ({
      isCaptured: (source) => bySource.has(source),
      image: ({ source, alt }) => {
        const view = bySource.get(source)
        if (view?.uri !== undefined) {
          return (
            <TextSpan
              style={{ color: theme.link }}
              accessibilityRole="link"
              onPress={() => openImage(view)}
            >
              {alt.trim() === '' ? view.name : alt}
            </TextSpan>
          )
        }
        if (!isRemoteImageSource(source)) return undefined
        return (
          <ContentBoundary fallback={<ImageNotAvailable />}>
            <MarkdownImage
              source={source}
              alt={alt}
              galleryId={markdownImageKeyOf({ rowId: row.id, source })}
            />
          </ContentBoundary>
        )
      },
      math: ({ source, display }) => (
        <ContentBoundary fallback={<MathSource source={source} />}>
          <MathView source={source} display={display} />
        </ContentBoundary>
      ),
      file: ({ source, children }) => {
        const view = bySource.get(source)
        if (view?.uri === undefined) return undefined
        return (
          <TextSpan
            style={{ color: theme.link }}
            accessibilityRole="link"
            onPress={() => open(view)}
          >
            {children}
          </TextSpan>
        )
      },
    }),
    [bySource, open, openImage, row.id, theme.link],
  )
  const linkProps =
    ownsSessionFileLinks({ senderSessionId: row.senderSessionId, sessionId }) &&
    fileLinkPress !== undefined
      ? { onLinkPress: fileLinkPress }
      : {}

  if (row.author === EMessageAuthor.Atlas) {
    const caption = senderLabelOf({ row, sessionNameOf })
    return (
      <View ref={messageNodeRef} style={styles.message}>
        {caption === undefined ? (
          <Markdown
            value={row.text}
            selectable
            renderDiagram={renderDiagram}
            sources={markdownSources}
            onCopyCode={copyCode}
            speech={speechMarkdown}
            {...linkProps}
          />
        ) : (
          <InboundBubble caption={caption}>
            <Markdown
              value={row.text}
              selectable
              renderDiagram={renderDiagram}
              sources={markdownSources}
              onCopyCode={copyCode}
              speech={speechMarkdown}
              {...linkProps}
            />
          </InboundBubble>
        )}
        <AttachmentRow views={standalone} onOpen={open} onOpenImage={openImage} />
        <MessageRowFooter
          at={row.at}
          align="start"
          actions={actions}
          copied={copied}
          readAloud={readAloudGlyph()}
          onAction={handleAction}
        />
      </View>
    )
  }

  if (row.command !== undefined) return <CommandMessage command={row.command} at={row.at} />

  const bubbleStyle = hasCodeFence(row.text) ? styles.wideBubble : undefined

  if (row.staged === true) {
    return (
      <View style={[styles.you, styles.staged]}>
        <AttachmentRow views={standalone} onOpen={open} onOpenImage={openImage} />
        {row.text.trim().length > 0 ? (
          <Bubble style={bubbleStyle}>
            <Markdown
              value={row.text}
              breaks
              selectable
              renderDiagram={renderDiagram}
              sources={markdownSources}
              onCopyCode={copyCode}
              {...linkProps}
            />
          </Bubble>
        ) : null}
      </View>
    )
  }

  return (
    <View style={styles.you}>
      <AttachmentRow views={standalone} onOpen={open} onOpenImage={openImage} />
      {row.text.trim().length > 0 ? (
        <Bubble style={bubbleStyle}>
          <Markdown
            value={row.text}
            breaks
            selectable
            renderDiagram={renderDiagram}
            sources={markdownSources}
            onCopyCode={copyCode}
            {...linkProps}
          />
        </Bubble>
      ) : null}
      <MessageRowFooter
        at={row.at}
        align="end"
        queuedLabel={queuedLabel}
        actions={actions}
        copied={copied}
        onAction={handleAction}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  staged: {
    opacity: 0.45,
  },
  wideBubble: {
    width: '80%',
  },
  message: {
    gap: space(2),
  },
  you: {
    alignItems: 'flex-end',
    gap: space(2),
  },
  command: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: space(1.5),
  },
  commandText: {
    flexShrink: 1,
  },
})
