import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'

type Props = Record<string, unknown>

const mergeClassName = (parent: unknown, child: unknown): string | undefined => {
  const parts = [parent, child].filter(
    (value): value is string => typeof value === 'string' && value.length > 0,
  )
  return parts.length === 0 ? undefined : parts.join(' ')
}

const compose = (parent: unknown, child: unknown): unknown =>
  typeof parent === 'function' && typeof child === 'function'
    ? (...args: unknown[]) => {
        parent(...args)
        child(...args)
      }
    : (child ?? parent)

/**
 * Merges the part's props onto its single child, the way Base UI's `asChild` does: the child keeps
 * its own element and class names, and the part's handler runs first.
 */
export function Slot({ children, ...props }: Props & { children?: ReactNode }): ReactElement {
  const only = Children.only(children)
  if (!isValidElement<Props>(only)) throw new Error('asChild needs one element')
  const child = only as ReactElement<Props>
  const merged: Props = { ...props, ...child.props }
  merged['className'] = mergeClassName(props['className'], child.props['className'])
  for (const key of Object.keys(props)) {
    if (key.startsWith('on') && key in child.props) {
      merged[key] = compose(props[key], child.props[key])
    }
  }
  return cloneElement(child, merged)
}
