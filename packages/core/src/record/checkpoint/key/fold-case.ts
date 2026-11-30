import type { RecordEventBody } from '../../event'

export type FoldCase = {
  name: string
  prefix: readonly RecordEventBody[]
  event: RecordEventBody
}
