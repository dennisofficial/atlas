import { oneLine } from '../text/one-line'

export enum ESpeechSegment {
  Prose = 'prose',
  Code = 'code',
  Table = 'table',
  Diagram = 'diagram',
}

export interface ISpeechKeyer {
  prose(display: string): string
  block(kind: Exclude<ESpeechSegment, ESpeechSegment.Prose>): string
}

const normalize = (display: string): string => oneLine(display).toLowerCase()

export function createSpeechKeyer(): ISpeechKeyer {
  const seen = new Map<string, number>()
  const blocks = new Map<ESpeechSegment, number>()
  return {
    prose(display) {
      const normalized = normalize(display)
      const count = seen.get(normalized) ?? 0
      seen.set(normalized, count + 1)
      return `s:${normalized}#${count}`
    },
    block(kind) {
      const count = blocks.get(kind) ?? 0
      blocks.set(kind, count + 1)
      return `${kind}#${count}`
    },
  }
}
