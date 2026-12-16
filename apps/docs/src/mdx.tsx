import { cn } from '@dltech/atlas-ui'
import { FileTree } from '@dltech/atlas-ui/ai/file-tree'
import { GuideCallout } from '@dltech/atlas-ui/ai/guide-callout'
import { GuideCode, GuideCodeGroup, GuidePackageInstall } from '@dltech/atlas-ui/ai/guide-code'
import { GuideRelated, GuideRelatedCard } from '@dltech/atlas-ui/ai/guide-related'
import { GuideSteps } from '@dltech/atlas-ui/ai/guide-steps'
import { GuideTypeTable } from '@dltech/atlas-ui/ai/guide-type-table'
import { ImageZoom } from '@dltech/atlas-ui/ai/image-zoom'
import { type ComponentProps, isValidElement, type ReactNode } from 'react'

import { languageOf, slugOf, textOf, withoutNode } from './mdx-code'

type HeadingLevel = 2 | 3 | 4

const HEADING_CLASS: Record<HeadingLevel, string> = {
  2: 'mt-12 mb-3 text-2xl font-semibold tracking-tight',
  3: 'mt-8 mb-2 text-lg font-semibold tracking-tight',
  4: 'mt-6 mb-2 text-base font-semibold',
}

function AnchoredHeading({
  level,
  className,
  children,
  id,
  ...props
}: ComponentProps<'h2'> & { level: HeadingLevel }) {
  const text = textOf(children)
  const anchor = id ?? slugOf(text)
  const Tag = `h${level}` as 'h2' | 'h3' | 'h4'
  return (
    <Tag
      id={anchor}
      className={cn(
        'group/heading scroll-mt-28 text-balance text-foreground',
        HEADING_CLASS[level],
        className,
      )}
      {...withoutNode(props)}
    >
      {children}
      <a
        href={`#${anchor}`}
        aria-label={`Link to ${text}`}
        className="ms-2 text-muted-foreground opacity-0 transition-opacity group-hover/heading:opacity-100 focus-visible:opacity-100"
      >
        #
      </a>
    </Tag>
  )
}

function imageIn({ children }: { children: ReactNode }): { src: string; alt: string } | null {
  const items = Array.isArray(children) ? children : [children]
  if (items.length !== 1) return null
  const only = items[0]
  if (!isValidElement<{ src?: string; alt?: string }>(only) || only.type !== 'img') return null
  if (only.props.src === undefined) return null
  return { src: only.props.src, alt: only.props.alt ?? '' }
}

function MdxParagraph({ children, className, ...props }: ComponentProps<'p'>) {
  const image = imageIn({ children })
  if (image !== null) {
    return (
      <div className="my-6">
        <ImageZoom src={image.src} alt={image.alt} />
      </div>
    )
  }
  return (
    <p className={cn('my-4 leading-7 text-foreground/80', className)} {...withoutNode(props)}>
      {children}
    </p>
  )
}

function MdxPre({ children, title, ...props }: ComponentProps<'pre'>) {
  const child = isValidElement<{ className?: string }>(children) ? children : null
  const dataLanguage = (props as Record<string, unknown>)['data-language']
  return (
    <GuideCode
      className="mb-4"
      code={textOf(children)}
      language={languageOf(
        typeof dataLanguage === 'string' ? dataLanguage : undefined,
        child?.props.className,
      )}
      title={title}
    />
  )
}

function MdxTable({ children, className, ...props }: ComponentProps<'table'>) {
  return (
    <div className="my-6 w-full overflow-x-auto">
      <table className={cn('w-full border-collapse text-sm', className)} {...withoutNode(props)}>
        {children}
      </table>
    </div>
  )
}

const CELL = 'border-b border-border px-3 py-2 text-start align-top'

export const mdxComponents = {
  Callout: GuideCallout,
  Steps: GuideSteps,
  PackageInstall: GuidePackageInstall,
  CodeGroup: GuideCodeGroup,
  TypeTable: GuideTypeTable,
  Related: GuideRelated,
  RelatedCard: GuideRelatedCard,
  FileTree,
  h2: (props: ComponentProps<'h2'>) => <AnchoredHeading level={2} {...props} />,
  h3: (props: ComponentProps<'h2'>) => <AnchoredHeading level={3} {...props} />,
  h4: (props: ComponentProps<'h2'>) => <AnchoredHeading level={4} {...props} />,
  p: MdxParagraph,
  a: (props: ComponentProps<'a'>) => (
    <a
      className="font-medium text-foreground underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground"
      {...withoutNode(props)}
    />
  ),
  strong: (props: ComponentProps<'strong'>) => (
    <strong className="font-medium text-foreground" {...withoutNode(props)} />
  ),
  ul: (props: ComponentProps<'ul'>) => (
    <ul className="my-4 list-disc space-y-2 ps-6 text-foreground/80" {...withoutNode(props)} />
  ),
  ol: (props: ComponentProps<'ol'>) => (
    <ol className="my-4 list-decimal space-y-2 ps-6 text-foreground/80" {...withoutNode(props)} />
  ),
  li: (props: ComponentProps<'li'>) => (
    <li className="leading-7 [&>p]:my-0" {...withoutNode(props)} />
  ),
  blockquote: (props: ComponentProps<'blockquote'>) => (
    <blockquote
      className="my-6 border-s-2 border-border ps-4 text-muted-foreground [&>p]:my-2"
      {...withoutNode(props)}
    />
  ),
  hr: (props: ComponentProps<'hr'>) => (
    <hr className="my-10 border-border" {...withoutNode(props)} />
  ),
  code: (props: ComponentProps<'code'>) => (
    <code
      className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground"
      {...withoutNode(props)}
    />
  ),
  pre: MdxPre,
  table: MdxTable,
  thead: (props: ComponentProps<'thead'>) => (
    <thead
      className="text-foreground [&_tr]:border-b [&_tr]:border-border"
      {...withoutNode(props)}
    />
  ),
  tbody: (props: ComponentProps<'tbody'>) => <tbody {...withoutNode(props)} />,
  tr: (props: ComponentProps<'tr'>) => (
    <tr className="[&+tr]:border-t [&+tr]:border-border" {...withoutNode(props)} />
  ),
  th: (props: ComponentProps<'th'>) => (
    <th className={cn(CELL, 'font-medium text-foreground')} {...withoutNode(props)} />
  ),
  td: (props: ComponentProps<'td'>) => (
    <td className={cn(CELL, 'text-foreground/80')} {...withoutNode(props)} />
  ),
}

export default mdxComponents
