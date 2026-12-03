import { isValidElement, type ReactNode } from 'react'

const keyOf = (child: ReactNode) => (isValidElement(child) ? child.key : null)

export function prependUpdateOf(args: {
  previous: ReactNode[]
  content: ReactNode[]
  fixedItemCount: number
}) {
  const { previous, content, fixedItemCount } = args
  const firstKey = keyOf(previous[fixedItemCount])
  const index = content.findIndex((child) => keyOf(child) === firstKey)
  const added = index - fixedItemCount
  const unchanged = previous.every((child, position) => {
    const nextPosition = position < fixedItemCount ? position : position + added
    return keyOf(child) === keyOf(content[nextPosition])
  })
  if (firstKey === null || added <= 0 || !unchanged) return { content, shift: false }
  return { content: content.slice(0, previous.length + added), shift: true }
}
