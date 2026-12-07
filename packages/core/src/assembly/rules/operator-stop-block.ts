import { ELane, envelopeOf } from '../../context/envelope'
import type { AssistantPart } from '../../events/body'

export const OPERATOR_STOPPED = 'The operator stopped your previous reply here.'

export const operatorStopBlock = (): string =>
  envelopeOf({ lane: ELane.Notice, source: 'operator-stop', body: OPERATOR_STOPPED })

export const isSpokenPart = (part: AssistantPart): boolean => part.type === 'text'
