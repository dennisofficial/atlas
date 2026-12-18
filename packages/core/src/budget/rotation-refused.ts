import { EReliefTrigger } from './relief-decision'

export const ROTATION_REFUSED_NOTICE_STEPS = 1

const sentenceOf = (reason: string): string => {
  const trimmed = reason.trim()
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

export function rotationRefusedText(args: { trigger: EReliefTrigger; reason: string }): string {
  const attempt =
    args.trigger === EReliefTrigger.Self
      ? 'Your rotate_context call did not rotate the context.'
      : 'Atlas tried to rotate the context because it is large, but the rotation failed.'
  return `${attempt} ${sentenceOf(args.reason)} Your history is unchanged. Go on with the current work.`
}
