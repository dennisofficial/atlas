import { EToolEffect } from './tool'

export const TOOL_EFFECTS: readonly EToolEffect[] = Object.values(EToolEffect)

export function toToolEffect(written: string): EToolEffect | undefined {
  return TOOL_EFFECTS.find((effect) => effect === written)
}
