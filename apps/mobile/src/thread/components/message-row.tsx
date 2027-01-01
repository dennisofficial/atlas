import { needsTranscriptUrl } from '@dltech/atlas-client/transcript'
import {
  type IMarkdownSources,
  Bubble,
  type IRenderDiagramArgs,
  Markdown,
  TextSpan,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import { copyCode } from '../../clipboard/copy-code'
import { useSessionFileLinkPress } from '../links/use-session-file-link-press'
import { ownsSessionFileLinks } from '../links/session-file-link-owner'
import { DiagramCard } from '../diagrams/diagram-card'
import { hasCodeFence } from '../diagrams/diagram-layout'
import type { MessageActionHandlers, QueuedMessageActions } from '../message-actions'
import { capturedReferencesOf } from '../captured-references'
import { MathSource, MathView } from '../math/math-view'
import { markdownImageKeyOf } from '../photos/gallery'
import { EMessageAuthor, senderLabelOf, type MessageRow, type SessionNameOf } from '../rows'
import { CommandMessage } from './command-message'
import { ContentBoundary } from './content-boundary'
import { InboundBubble } from './inbound-bubble'
import { ImageNotAvailable, ContextMarkdownImage, MarkdownImage } from './markdown-image'
import { isRemoteImageSource } from './markdown-image-frame'
import { CapturedMarkdownVideo, VideoNotPlayable } from './markdown-video'
import { contextImagePathOf } from '../photos/context-image-source'
import { AttachmentRow } from './message-attachments'
import { MessageRowFooter } from './message-footer'
import { useAttachmentOpen } from './use-attachment-open'
import { useAttachmentSources } from './use-attachment-sources'
import { useMessageReadAloud } from '../speech/use-message-read-aloud'
import { useMessageActions } from './use-message-actions'

const renderDiagram = ({ source, closed }: IRenderDiagramArgs) => (
  <DiagramCard source={source} closed={closed} />
)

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
  const {
    messageNodeRef,
    readAloud,
    glyph,
    markdown: speechMarkdown,
    handleReadAloud,
  } = useMessageReadAloud({ row })
  const { actions, copied, handleAction } = useMessageActions({
    row,
    queued: queuedLabel !== undefined,
    handlers: messageActions,
    queuedActions,
    readAloud,
    onReadAloud: handleReadAloud,
  })
  const sources = useAttachmentSources({
    threadId,
    sessionId,
    attachments:
      sessionId === undefined ? row.attachments : row.attachments.filter(needsTranscriptUrl),
  })
  const fileLinkPress = useSessionFileLinkPress({ sessionId })
  const theme = useTheme()
  const { bySource, standalone } = useMemo(
    () => capturedReferencesOf({ attachments: row.attachments, sources }),
    [row.attachments, sources],
  )
  const allowLive = ownsSessionFileLinks({ senderSessionId: row.senderSessionId, sessionId })
  const { open, openImage } = useAttachmentOpen({
    threadId,
    sessionId,
    allowLive,
    attachments: row.attachments,
  })
  const markdownSources = useMemo<IMarkdownSources>(
    () => ({
      isCaptured: (source) => bySource.has(source),
      picture: ({ source, alt }) => {
        const view = bySource.get(source)
        if (view?.video === true && view.uri !== undefined) {
          return (
            <ContentBoundary fallback={<VideoNotPlayable />}>
              <CapturedMarkdownVideo
                url={view.uri}
                alt={alt.trim() === '' ? view.name : alt}
                name={view.name}
                threadId={threadId}
                pathname={view.pathname}
              />
            </ContentBoundary>
          )
        }
        const contextImage = contextImagePathOf({
          source,
          sessionId,
          senderSessionId: row.senderSessionId,
          captured: bySource.has(source),
        })
        if (contextImage !== undefined) {
          return (
            <ContentBoundary fallback={<ImageNotAvailable />}>
              <ContextMarkdownImage
                sessionId={contextImage.sessionId}
                path={contextImage.path}
                alt={alt}
                galleryId={markdownImageKeyOf({ rowId: row.id, source })}
              />
            </ContentBoundary>
          )
        }
        if (view !== undefined || !isRemoteImageSource(source)) return undefined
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
      image: ({ source, alt }) => {
        const view = bySource.get(source)
        if (view?.uri === undefined) return undefined
        return (
          <TextSpan
            style={{ color: theme.link }}
            accessibilityRole="link"
            onPress={() => (view.video ? open(view) : openImage(view))}
          >
            {alt.trim() === '' ? view.name : alt}
          </TextSpan>
        )
      },
      math: ({ source, display }) => (
        <ContentBoundary fallback={<MathSource source={source} />}>
          <MathView source={source} display={display} />
        </ContentBoundary>
      ),
      file: ({ source, children }) => {
        const view = bySource.get(source)
        if (view === undefined || (view.uri === undefined && (!view.saved || !sessionId)))
          return undefined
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
    [bySource, open, openImage, row.id, row.senderSessionId, sessionId, theme.link, threadId],
  )
  const linkProps = allowLive && fileLinkPress !== undefined ? { onLinkPress: fileLinkPress } : {}

  if (row.author === EMessageAuthor.Atlas) {
    const caption = senderLabelOf({ row, sessionNameOf })
    return (
      <View ref={messageNodeRef} style={styles.message}>
        {caption === undefined ? (
          <Markdown
            value={row.text}
            selectable
            streaming={row.streaming}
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
              streaming={row.streaming}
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
          readAloud={glyph}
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
})
