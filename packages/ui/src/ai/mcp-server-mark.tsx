'use client'

import { useState } from 'react'
import { cn } from 'cn'

import { mcpIconVariantsOf, type McpIconUrls } from './mcp-icon-variants'

export interface McpServerMarkProps {
  server: string
  icon?: McpIconUrls | undefined
  className?: string
}

const BOX = 'relative flex size-4 shrink-0 overflow-hidden rounded-[4px]'
const EDGE = 'pointer-events-none absolute inset-0 rounded-[4px] ring-1 ring-inset ring-border/60'

function Edges({ icon }: { icon: McpIconUrls | undefined }) {
  return (
    <>
      {icon?.lightEdge === true && (
        <span aria-hidden="true" data-edge="light" className={cn(EDGE, 'dark:hidden')} />
      )}
      {icon?.darkEdge === true && (
        <span aria-hidden="true" data-edge="dark" className={cn(EDGE, 'hidden dark:block')} />
      )}
    </>
  )
}

function Monogram({ server, className }: { server: string; className: string | undefined }) {
  const letter = server.trim().charAt(0).toUpperCase() || '?'
  return (
    <span
      aria-hidden="true"
      data-slot="mcp-server-mark"
      className={cn(
        BOX,
        'items-center justify-center bg-muted text-[10px] leading-none font-medium text-muted-foreground',
        className,
      )}
    >
      {letter}
    </span>
  )
}

/** The icon an MCP call wears where a tool's icon would be, or a letter tile when there is none. */
export function McpServerMark({ server, icon, className }: McpServerMarkProps) {
  const variants = mcpIconVariantsOf(icon)
  const key = variants === null ? null : `${variants.light}|${variants.dark}`
  const [failedKey, setFailedKey] = useState<string | null>(null)
  if (variants === null || failedKey === key)
    return <Monogram server={server} className={className} />
  const handleError = () => setFailedKey(key)
  const image = (src: string, visibility: string) => (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={handleError}
      className={cn('size-full object-cover', visibility)}
    />
  )
  return (
    <span aria-hidden="true" data-slot="mcp-server-mark" className={cn(BOX, className)}>
      {variants.light === variants.dark ? (
        image(variants.light, '')
      ) : (
        <>
          {image(variants.light, 'dark:hidden')}
          {image(variants.dark, 'hidden dark:block')}
        </>
      )}
      <Edges icon={icon} />
    </span>
  )
}
