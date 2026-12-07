import { createFeatureRegistry } from './feature-registry'
import { createCalculatorFeature, calculate } from '../__fixtures__/calculator'

export const calculatorFeature = createCalculatorFeature({ evaluate: calculate })

export const registry = createFeatureRegistry({ features: [calculatorFeature] })

const SUITE_ALIASES: Readonly<Record<string, string>> = {
  smoke: calculatorFeature.id,
}

export function resolveSuiteId({ suite }: { suite: string }): string {
  return SUITE_ALIASES[suite] ?? suite
}
