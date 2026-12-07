import { EContextTone } from '@dltech/atlas-core'

import { theme } from './theme'

export const ROTATE_COMMAND = '/rotate'

export function contextToneColorOf(tone: EContextTone): string {
  if (tone === EContextTone.Danger) return theme.error
  if (tone === EContextTone.Warning) return theme.warn
  return theme.meta
}

export const isContextWarning = (tone: EContextTone): boolean =>
  tone === EContextTone.Warning || tone === EContextTone.Danger
