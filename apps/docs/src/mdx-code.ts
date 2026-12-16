import type { ReactNode } from 'react'
import { isValidElement } from 'react'

export function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

export function languageOf(...candidates: (string | undefined)[]): string {
  for (const candidate of candidates) {
    if (candidate === undefined) continue
    const match = /language-([\w-]+)/.exec(candidate)
    if (match?.[1] !== undefined) return match[1]
    if (/^[\w-]+$/.test(candidate)) return candidate
  }
  return 'text'
}

export function slugOf(text: string): string {
  return text
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
}

export function withoutNode<T extends object>(props: T): Omit<T, 'node'> {
  const rest = { ...props } as T & { node?: unknown }
  delete rest.node
  return rest
}
