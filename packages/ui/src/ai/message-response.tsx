'use client'

import 'katex/dist/katex.min.css'

import { memo, useMemo } from 'react'
import type { ComponentProps, ComponentType, ReactNode } from 'react'
import { createMathPlugin } from '@streamdown/math'
import { mermaid, type DiagramPlugin } from '@streamdown/mermaid'
import { cn } from 'cn'
import remarkBreaks from 'remark-breaks'
import remarkGemoji from 'remark-gemoji'
import {
  defaultComponents,
  defaultRemarkPlugins,
  Streamdown,
  type Components,
  type ExtraProps,
} from 'streamdown'

import { DiagramMessageScope, MermaidErrorView } from './internal/diagram-repair-context'
import { remarkGithubAlerts } from './internal/markdown-alerts'
import { remarkLiteralHtml } from './internal/markdown-literal-html'
import {
  MarkdownLinkClickContext,
  markdownComponents,
  type MarkdownLinkClick,
} from './internal/markdown-elements'
import { keepLeadingSpaces } from './internal/markdown-indent'
import {
  localFilePathOf,
  localImagePathOf,
  remarkCapturedImages,
  remarkLocalCaptures,
  remarkLocalFiles,
  remarkLocalImages,
  remarkLocalSources,
} from './internal/markdown-local-images'
import { remarkLocalLinks } from './internal/markdown-local-links'
import { nestUnderIndentedListItems } from './internal/markdown-lists'
import { starRuleHandler } from './internal/markdown-rules'
import { repairTableDelimiters } from './internal/markdown-tables'
import { mermaidOptionsOf } from './internal/mermaid-theme'
import { useDiagramWheelDamping } from './internal/mermaid-wheel'
import { mermaidWithReadableLabels } from '#lib/mermaid-contrast'
import { useColorScheme } from '#hooks/use-color-scheme'
import { EColorScheme } from '../tokens'

export type LocalImageProps = { path: string; alt: string }

export type LocalFileProps = { path: string; children?: ReactNode | undefined }

export type MessageResponseProps = ComponentProps<typeof Streamdown> & {
  onLinkClick?: MarkdownLinkClick
  localImage?: ComponentType<LocalImageProps>
  localFile?: ComponentType<LocalFileProps>
  cacheAllImages?: boolean
  repairDiagrams?: boolean
  messageId?: string
  breaks?: boolean
}

export type MessageRehypePlugin = NonNullable<MessageResponseProps['rehypePlugins']>[number]

export { isRemoteImageSource } from './internal/markdown-local-images'

// remark-math pairs the first `$` with the next one even across a clause, so money in an agent
// reply ("for $21.94, ten times … cost $54.80") rendered as KaTeX: math mode drops the spaces,
// sets the run in a serif italic, shows `*` literally and refuses to wrap. Only `$$` is math.
const mathPlugin = createMathPlugin({ singleDollarTextMath: false })
const remarkPlugins = [
  ...Object.values(defaultRemarkPlugins),
  remarkGemoji,
  remarkGithubAlerts,
  remarkLiteralHtml,
]
const remarkPluginsWithBreaks = [...remarkPlugins, remarkBreaks]
const capturePluginOf = (args: {
  cacheAllImages: boolean
  localImages: boolean
  localFiles: boolean
}) => {
  if (args.localImages && args.localFiles)
    return args.cacheAllImages ? remarkLocalCaptures : remarkLocalSources
  if (args.localImages) return args.cacheAllImages ? remarkCapturedImages : remarkLocalImages
  return args.localFiles ? remarkLocalFiles : undefined
}

const remarkPluginsOf = (args: {
  breaks: boolean
  cacheAllImages: boolean
  localImages: boolean
  localFiles: boolean
  localLinks: boolean
}) => {
  const base = args.breaks ? remarkPluginsWithBreaks : remarkPlugins
  const capture = capturePluginOf(args)
  const withCaptures = capture === undefined ? base : [...base, capture]
  return args.localLinks && !args.localFiles ? [...withCaptures, remarkLocalLinks] : withCaptures
}
const DefaultImage = defaultComponents.img

const imageComponentOf = (LocalImage: ComponentType<LocalImageProps>): Components['img'] =>
  function MarkdownImage(props) {
    const path = localImagePathOf(props.src)
    if (path === undefined) return DefaultImage === undefined ? null : <DefaultImage {...props} />
    return <LocalImage path={path} alt={props.alt ?? ''} />
  }
const DefaultLink = markdownComponents.a as
  | ComponentType<ComponentProps<'a'> & ExtraProps>
  | undefined

const fileComponentOf = (LocalFile: ComponentType<LocalFileProps>): Components['a'] =>
  function MarkdownLocalFile({ href, children, node: _node, ...props }) {
    const path = localFilePathOf(href)
    if (path !== undefined) return <LocalFile path={path}>{children}</LocalFile>
    return DefaultLink === undefined ? (
      <a href={href} {...props}>
        {children}
      </a>
    ) : (
      <DefaultLink href={href} {...props}>
        {children}
      </DefaultLink>
    )
  }

const allowedTags = { blockquote: ['cite', 'dataAlert'] }
const remendOptions = { handlers: [starRuleHandler] }
const linkSafety = { enabled: false }
const messageMermaidOptionsOf = (scheme: EColorScheme) => ({
  ...mermaidOptionsOf(scheme),
  errorComponent: MermaidErrorView,
})
const messageMermaidOptions: Record<EColorScheme, ReturnType<typeof messageMermaidOptionsOf>> = {
  [EColorScheme.Dark]: messageMermaidOptionsOf(EColorScheme.Dark),
  [EColorScheme.Light]: messageMermaidOptionsOf(EColorScheme.Light),
}

const diagramPlugin: DiagramPlugin = {
  ...mermaid,
  getMermaid(config) {
    const instance = mermaid.getMermaid(config)
    return {
      ...instance,
      async render(id, source) {
        const result = await instance.render(id, source)
        return { ...result, svg: mermaidWithReadableLabels(result.svg) }
      },
    }
  },
}
const plugins = { mermaid: diagramPlugin, math: mathPlugin }

export const MessageResponse = memo(
  function MessageResponse({
    className,
    components,
    onLinkClick,
    localImage,
    localFile,
    cacheAllImages = false,
    repairDiagrams = true,
    messageId,
    breaks = false,
    rehypePlugins,
    children,
    ...props
  }: MessageResponseProps) {
    const merged = useMemo(
      () => ({
        ...markdownComponents,
        ...(localImage === undefined ? {} : { img: imageComponentOf(localImage) }),
        ...(localFile === undefined ? {} : { a: fileComponentOf(localFile) }),
        ...components,
      }),
      [components, localImage, localFile],
    )
    const remark = useMemo(
      () =>
        remarkPluginsOf({
          breaks,
          cacheAllImages,
          localImages: localImage !== undefined,
          localFiles: localFile !== undefined,
          localLinks: onLinkClick !== undefined,
        }),
      [breaks, localImage, localFile, cacheAllImages, onLinkClick],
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
    const colorScheme = useColorScheme()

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
            mermaid={messageMermaidOptions[colorScheme]}
            plugins={plugins}
            remarkPlugins={remark}
            rehypePlugins={rehypePlugins}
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
    previous.localFile === next.localFile &&
    previous.cacheAllImages === next.cacheAllImages &&
    previous.repairDiagrams === next.repairDiagrams &&
    previous.messageId === next.messageId &&
    previous.rehypePlugins === next.rehypePlugins,
)

MessageResponse.displayName = 'MessageResponse'
