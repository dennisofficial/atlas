'use client'

import 'katex/dist/katex.min.css'

import { memo, useMemo } from 'react'
import type { ComponentProps, ComponentType } from 'react'
import { createMathPlugin } from '@streamdown/math'
import { mermaid } from '@streamdown/mermaid'
import { cn } from 'cn'
import remarkBreaks from 'remark-breaks'
import remarkGemoji from 'remark-gemoji'
import { defaultComponents, defaultRemarkPlugins, Streamdown, type Components } from 'streamdown'

import { DiagramMessageScope, MermaidErrorView } from './internal/diagram-repair-context'
import { remarkGithubAlerts } from './internal/markdown-alerts'
import { remarkLiteralHtml } from './internal/markdown-literal-html'
import {
  MarkdownLinkClickContext,
  markdownComponents,
  type MarkdownLinkClick,
} from './internal/markdown-elements'
import { keepLeadingSpaces } from './internal/markdown-indent'
import { localImagePathOf, remarkLocalImages } from './internal/markdown-local-images'
import { remarkLocalLinks } from './internal/markdown-local-links'
import { nestUnderIndentedListItems } from './internal/markdown-lists'
import { starRuleHandler } from './internal/markdown-rules'
import { repairTableDelimiters } from './internal/markdown-tables'
import { mermaidOptions } from './internal/mermaid-theme'
import { useDiagramWheelDamping } from './internal/mermaid-wheel'

export type LocalImageProps = { path: string; alt: string }

export type MessageResponseProps = ComponentProps<typeof Streamdown> & {
  onLinkClick?: MarkdownLinkClick
  localImage?: ComponentType<LocalImageProps>
  repairDiagrams?: boolean
  messageId?: string
  breaks?: boolean
}

// remark-math pairs the first `$` with the next one even across a clause, so money in an agent
// reply ("for $21.94, ten times … cost $54.80") rendered as KaTeX: math mode drops the spaces,
// sets the run in a serif italic, shows `*` literally and refuses to wrap. Only `$$` is math.
const plugins = {
  mermaid,
  math: createMathPlugin({ singleDollarTextMath: false }),
}
const remarkPlugins = [
  ...Object.values(defaultRemarkPlugins),
  remarkGemoji,
  remarkGithubAlerts,
  remarkLiteralHtml,
]
const remarkPluginsWithBreaks = [...remarkPlugins, remarkBreaks]
const remarkPluginsOf = (args: { breaks: boolean; localImages: boolean; localLinks: boolean }) => {
  const base = args.breaks ? remarkPluginsWithBreaks : remarkPlugins
  const withImages = args.localImages ? [...base, remarkLocalImages] : base
  return args.localLinks ? [...withImages, remarkLocalLinks] : withImages
}
const DefaultImage = defaultComponents.img

const imageComponentOf = (LocalImage: ComponentType<LocalImageProps>): Components['img'] =>
  function MarkdownImage(props) {
    const path = localImagePathOf(props.src)
    if (path === undefined) return DefaultImage === undefined ? null : <DefaultImage {...props} />
    return <LocalImage path={path} alt={props.alt ?? ''} />
  }
const allowedTags = { blockquote: ['cite', 'dataAlert'] }
const remendOptions = { handlers: [starRuleHandler] }
const linkSafety = { enabled: false }
const messageMermaidOptions = {
  ...mermaidOptions,
  errorComponent: MermaidErrorView,
}

export const MessageResponse = memo(
  function MessageResponse({
    className,
    components,
    onLinkClick,
    localImage,
    repairDiagrams = true,
    messageId,
    breaks = false,
    children,
    ...props
  }: MessageResponseProps) {
    const merged = useMemo(
      () => ({
        ...markdownComponents,
        ...(localImage === undefined ? {} : { img: imageComponentOf(localImage) }),
        ...components,
      }),
      [components, localImage],
    )
    const remark = useMemo(
      () =>
        remarkPluginsOf({
          breaks,
          localImages: localImage !== undefined,
          localLinks: onLinkClick !== undefined,
        }),
      [breaks, localImage, onLinkClick],
    )
    const markdown = useMemo(() => {
      const repaired = nestUnderIndentedListItems(repairTableDelimiters(children ?? ''))
      return breaks ? keepLeadingSpaces(repaired) : repaired
    }, [children, breaks])
    const message = useMemo(
      () =>
        repairDiagrams
          ? { text: markdown, ...(messageId === undefined ? {} : { messageId }) }
          : undefined,
      [repairDiagrams, markdown, messageId],
    )
    useDiagramWheelDamping()

    return (
      <MarkdownLinkClickContext.Provider value={onLinkClick}>
        <DiagramMessageScope message={message}>
          <Streamdown
            className={cn(
              'size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&>*:last-child]:after:text-primary',
              className,
            )}
            allowedTags={allowedTags}
            components={merged}
            linkSafety={linkSafety}
            mermaid={messageMermaidOptions}
            plugins={plugins}
            remarkPlugins={remark}
            remend={remendOptions}
            {...props}
          >
            {markdown}
          </Streamdown>
        </DiagramMessageScope>
      </MarkdownLinkClickContext.Provider>
    )
  },
  (previous, next) =>
    previous.children === next.children &&
    previous.isAnimating === next.isAnimating &&
    previous.breaks === next.breaks &&
    previous.onLinkClick === next.onLinkClick &&
    previous.localImage === next.localImage &&
    previous.repairDiagrams === next.repairDiagrams &&
    previous.messageId === next.messageId,
)

MessageResponse.displayName = 'MessageResponse'
