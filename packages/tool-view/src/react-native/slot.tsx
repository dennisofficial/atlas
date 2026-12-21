import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'

type Props = Record<string, unknown>

const mergeStyle = (parent: unknown, child: unknown): unknown => {
  if (parent === undefined) return child
  if (child === undefined) return parent
  return [parent, child]
}

const compose = (parent: unknown, child: unknown): unknown =>
  typeof parent === 'function' && typeof child === 'function'
    ? (...args: unknown[]) => {
        parent(...args)
        child(...args)
      }
    : (child ?? parent)

/**
 * Renders a text part into the consumer's own element. React Native merges `style` as an array and
 * runs the part's handler first, the way Base UI's `asChild` does on the web.
 */
export function Slot({ children, ...props }: Props & { children?: ReactNode }): ReactElement {
  const only = Children.only(children)
  if (!isValidElement<Props>(only)) throw new Error('asChild needs one element')
  const child = only as ReactElement<Props>
  const merged: Props = { ...props, ...child.props }
  merged['style'] = mergeStyle(props['style'], child.props['style'])
  for (const key of Object.keys(props)) {
    if (key.startsWith('on') && key in child.props) {
      merged[key] = compose(props[key], child.props[key])
    }
  }
  return cloneElement(child, merged)
}
