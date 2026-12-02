import { type DefinitionMap, type SourcePredicate, parseInline } from './inline'
import type { MdBlock } from './md-block'

export interface IReadArgs {
  lines: string[]
  start: number
  depth: number
  breaks: boolean
  definitions: DefinitionMap
  isCaptured: SourcePredicate | undefined
}

export interface IParseArgs {
  lines: string[]
  depth: number
  breaks: boolean
  definitions: DefinitionMap
  isCaptured: SourcePredicate | undefined
}

export interface IRead {
  block: MdBlock
  next: number
}

export interface IRawItem {
  depth: number
  ordered: boolean
  marker: string
  text: string
}

export const lineGetter = (lines: string[]) => (index: number) => lines[index] ?? ''
export const isBlank = (line: string) => line.trim() === ''
export const expandTabs = (line: string) =>
  line.replace(/^\t+/, (tabs) => '    '.repeat(tabs.length))
export const inline = (text: string, args: IParseArgs) =>
  parseInline({
    text,
    depth: 0,
    definitions: args.definitions,
    isCaptured: args.isCaptured,
  })
