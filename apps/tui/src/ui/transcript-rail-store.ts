import type { EPromptStep } from '@dltech/atlas-client/transcript'

type PromptStepper = (step: EPromptStep) => void

let stepper: PromptStepper | null = null

export function applyPromptStepper(next: PromptStepper | null): void {
  stepper = next
}

export function stepPrompt(step: EPromptStep): void {
  stepper?.(step)
}
