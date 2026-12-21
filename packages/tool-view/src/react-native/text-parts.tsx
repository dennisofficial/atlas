import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { Text, type TextProps } from 'react-native'

import { useToolCall, useToolGroup } from '../react/context'
import { Slot } from './slot'

type TextPartChild = ReactNode | ((text: string) => ReactNode)

type TextPartProps = Omit<TextProps, 'children'> & {
  asChild?: boolean | undefined
  children?: TextPartChild
}

type TextPartOwnProps = TextPartProps & { text: string }

const withContent = (children: ReactNode, content: ReactNode): ReactNode => {
  const element = Children.only(children) as ReactElement<{ children?: ReactNode }>
  if (!isValidElement(element)) throw new Error('asChild needs one element')
  if (element.props.children !== undefined) return element
  return cloneElement(element, { children: content })
}

const TextPart = ({ asChild, children, text, ...props }: TextPartOwnProps) => {
  if (typeof children === 'function') return <>{children(text)}</>
  if (asChild === true) return <Slot {...props}>{withContent(children, text)}</Slot>
  return <Text {...props}>{children ?? text}</Text>
}

export function ToolGroupSummary({ asChild, children, ...props }: TextPartProps) {
  const group = useToolGroup()
  return (
    <TextPart asChild={asChild} {...props} text={group.formatter.sentence(group.views)}>
      {children}
    </TextPart>
  )
}

export function ToolGroupMeasure({ asChild, children, ...props }: TextPartProps) {
  const group = useToolGroup()
  return (
    <TextPart asChild={asChild} {...props} text={group.formatter.measure(group.views)}>
      {children}
    </TextPart>
  )
}

export function ToolCallTitle({ asChild, children, ...props }: TextPartProps) {
  const call = useToolCall()
  return (
    <TextPart asChild={asChild} {...props} text={call.formatter.title(call.view)}>
      {children}
    </TextPart>
  )
}

export function ToolCallTarget({ asChild, children, ...props }: TextPartProps) {
  const call = useToolCall()
  return (
    <TextPart asChild={asChild} {...props} text={call.formatter.target(call.view)}>
      {children}
    </TextPart>
  )
}

export function ToolCallStatus({ asChild, children, ...props }: TextPartProps) {
  const call = useToolCall()
  return (
    <TextPart asChild={asChild} {...props} text={call.formatter.state(call.view)}>
      {children}
    </TextPart>
  )
}

export function ToolCallStats({ asChild, children, ...props }: TextPartProps) {
  const call = useToolCall()
  return (
    <TextPart asChild={asChild} {...props} text={call.formatter.stats(call.view)}>
      {children}
    </TextPart>
  )
}

export function ToolCallElapsed({ asChild, children, ...props }: TextPartProps) {
  const call = useToolCall()
  const elapsed = call.view.elapsedMs
  if (elapsed === null) return null
  return (
    <TextPart asChild={asChild} {...props} text={call.formatter.elapsed(elapsed)}>
      {children}
    </TextPart>
  )
}
