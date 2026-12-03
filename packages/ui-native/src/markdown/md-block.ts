import type { MdSpan } from './inline'

export enum EMdBlock {
  Paragraph = 'paragraph',
  Heading = 'heading',
  List = 'list',
  Code = 'code',
  Quote = 'quote',
  Rule = 'rule',
  Table = 'table',
  Math = 'math',
}

export interface IMdListItem {
  depth: number
  marker: string
  spans: MdSpan[]
}

export type MdBlock =
  | { type: EMdBlock.Paragraph; spans: MdSpan[] }
  | { type: EMdBlock.Heading; level: number; spans: MdSpan[] }
  | { type: EMdBlock.List; ordered: boolean; items: IMdListItem[] }
  | { type: EMdBlock.Code; language?: string; value: string; closed: boolean }
  | { type: EMdBlock.Quote; blocks: MdBlock[] }
  | { type: EMdBlock.Rule }
  | { type: EMdBlock.Table; header: MdSpan[][]; rows: MdSpan[][][] }
  | { type: EMdBlock.Math; value: string }
