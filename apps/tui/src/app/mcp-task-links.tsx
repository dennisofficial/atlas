import { TextAttributes, type BoxRenderable, type TextRenderable } from '@opentui/core'
import { useRenderer } from '@opentui/react'
import React, { useRef, useState } from 'react'

import {
  answerMcpTaskLink,
  EMcpTaskLinkStep,
  mcpTaskLinkCardKeyOf,
  mcpTaskLinkViewOf,
  type McpTaskLinkApi,
  type McpTaskLinkCard,
} from '@dltech/atlas-client/session'
import { EMcpTaskLinkAction } from '@dltech/atlas-core'

import { stripAnsi } from '../ui/ansi'
import { copyToClipboard } from '../ui/clipboard'
import { PANEL_PAD } from '../ui/components/panel'
import { useClickRegion } from '../ui/hooks/use-click-region'
import {
  EKeyGroup,
  EKeyLayer,
  KeyRegistryContext,
  useKeyBindings,
  type KeyRegistry,
} from '../ui/keys'
import { ENoticePosition, ENoticeTone, notify } from '../ui/notice-store'
import { theme } from '../ui/theme'
import { useLinkNavigation, type LinkNavigation } from './mcp-task-link-navigation'

export type McpTaskLinksControl = {
  api: McpTaskLinkApi
  sessionId: string
  keys: KeyRegistry
  cards: readonly McpTaskLinkCard[]
}

type OpenUrl = (url: string) => unknown

const plain = (text: string): string =>
  stripAnsi(text)
    .replace(/\s+/gu, ' ')
    .replace(/[\p{Cc}\p{Bidi_Control}]/gu, '')
    .trim()

const openedPage = async (args: { openUrl: OpenUrl; url: string }): Promise<boolean> => {
  try {
    return (await args.openUrl(args.url)) !== false
  } catch {
    return false
  }
}

function Action(props: {
  label: string
  chord: string
  navigation: LinkNavigation | undefined
  fg: string
  onPress: (() => void) | undefined
}): React.ReactNode {
  const action = useRef<TextRenderable>(null)
  const click = useClickRegion(props.onPress)
  const bound = props.navigation === undefined ? undefined : props.onPress
  useKeyBindings(
    bound !== undefined
      ? [
          {
            chord: props.chord,
            hint: props.label,
            layer: EKeyLayer.Block,
            group: EKeyGroup.Turn,
            run: () => {
              if (props.chord === 'f6' || props.navigation?.canPress(action.current)) bound()
            },
          },
        ]
      : [],
  )

  return (
    <text
      ref={action}
      flexShrink={0}
      selectable={false}
      fg={props.onPress === undefined ? theme.meta : props.fg}
      bg={click.wash.bg ?? theme.panelBg}
      {...click.handlers}
    >
      {bound ? <span fg={theme.body}>{` ${props.chord}`}</span> : null}
      {` ${props.label} `}
    </text>
  )
}

function LinkCard(props: {
  links: McpTaskLinksControl
  card: McpTaskLinkCard
  cells: number
  navigation: LinkNavigation | undefined
  maxRows: number
  openUrl: OpenUrl
}): React.ReactNode {
  const { links, card, navigation } = props
  const [rows, setRows] = useState(0)
  const tall = rows > props.maxRows
  const [step, setStep] = useState(EMcpTaskLinkStep.Idle)
  const declining = useRef(false)
  const attempt = useRef(0)
  const renderer = useRenderer()
  const view = mcpTaskLinkViewOf({ card, step })
  const title = Bun.wrapAnsi(plain(view.title), props.cells, { hard: true })
  const tool = plain(card.tool)
  const gap = Bun.stringWidth(`${title.split('\n').at(-1)}  ${tool}`) <= props.cells ? '  ' : '\n'
  const message = Bun.wrapAnsi(plain(card.message), props.cells, { hard: true })

  const handleAnswer = async (action: EMcpTaskLinkAction): Promise<void> => {
    if (declining.current) return
    const id = ++attempt.current
    if (action === EMcpTaskLinkAction.Accept) {
      setStep(EMcpTaskLinkStep.Idle)
      const opened = await openedPage({ openUrl: props.openUrl, url: card.url })
      if (id !== attempt.current) return
      if (!opened) {
        setStep(EMcpTaskLinkStep.BrowserFailed)
        return
      }
    } else {
      declining.current = true
      setStep(EMcpTaskLinkStep.Declining)
    }
    const result = await answerMcpTaskLink({
      api: links.api,
      sessionId: links.sessionId,
      card,
      action,
    })
    if (id !== attempt.current) return
    declining.current = result === EMcpTaskLinkStep.Declined
    setStep(result)
  }

  const handleCopy = () => {
    const copied = copyToClipboard({ renderer, text: card.url })
    notify({
      key: 'copy',
      position: ENoticePosition.Composer,
      tone: copied ? ENoticeTone.Done : ENoticeTone.Warn,
      text: copied ? 'URL copied' : 'clipboard unavailable',
    })
  }

  return (
    <box
      id={mcpTaskLinkCardKeyOf(card)}
      onSizeChange={function handleSizeChange(this: BoxRenderable) {
        setRows(this.height)
      }}
      flexShrink={0}
      paddingX={PANEL_PAD}
      backgroundColor={theme.overlayBg}
    >
      <text fg={theme.body} wrapMode="char">
        <span fg={theme.accent} attributes={TextAttributes.BOLD}>
          {title}
        </span>
        <span fg={theme.meta}>{`${gap}${tool}\n`}</span>
        {message === '' ? null : `${message}\n`}
        <span fg={theme.link} attributes={TextAttributes.BOLD}>
          {card.host}
        </span>
        {tall && navigation !== undefined ? <span fg={theme.body}> f6 More</span> : null}
        <span fg={theme.body}>{`\n${card.url}\n`}</span>
        <span fg={theme.meta}>{Bun.wrapAnsi(view.note, props.cells)}</span>
        {view.error === undefined ? null : (
          <span fg={theme.warn}>{`\n${Bun.wrapAnsi(view.error, props.cells)}`}</span>
        )}
      </text>
      <box flexDirection="row" flexWrap="wrap" columnGap={1} flexShrink={0}>
        <Action
          label={view.openLabel}
          chord="f7"
          navigation={navigation}
          fg={theme.link}
          onPress={view.busy ? undefined : () => void handleAnswer(EMcpTaskLinkAction.Accept)}
        />
        <Action
          label={view.declineLabel}
          chord="f8"
          navigation={navigation}
          fg={theme.body}
          onPress={view.busy ? undefined : () => void handleAnswer(EMcpTaskLinkAction.Decline)}
        />
        <Action
          label="Copy URL"
          chord="f9"
          navigation={navigation}
          fg={theme.body}
          onPress={handleCopy}
        />
        {navigation !== undefined && (links.cards.length > 1 || tall) ? (
          <Action
            label={links.cards.length > 1 ? 'Next' : 'Top'}
            chord="f6"
            navigation={navigation}
            fg={theme.body}
            onPress={navigation.handleNext}
          />
        ) : null}
      </box>
    </box>
  )
}

export function McpTaskLinks(props: {
  links: McpTaskLinksControl
  openUrl: OpenUrl
  width: number
  height: number
}): React.ReactNode {
  const { cards, keys } = props.links
  const navigation = useLinkNavigation(cards)
  const maxRows = Math.floor(props.height / 2)
  if (cards.length === 0) return null
  return (
    <KeyRegistryContext.Provider value={keys}>
      <scrollbox
        ref={navigation.attach}
        focusable={false}
        flexShrink={1}
        maxHeight={maxRows}
        contentOptions={{ minHeight: 0, gap: 1 }}
      >
        {cards.map((card, index) => (
          <LinkCard
            key={mcpTaskLinkCardKeyOf(card)}
            links={props.links}
            card={card}
            navigation={navigation.active === index ? navigation : undefined}
            maxRows={maxRows}
            openUrl={props.openUrl}
            cells={Math.max(1, props.width - 2 * PANEL_PAD - 1)}
          />
        ))}
      </scrollbox>
    </KeyRegistryContext.Provider>
  )
}
