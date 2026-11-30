import type { CoreSamples } from './sample-types'
import { SAMPLES_A } from './samples-a'
import { SAMPLES_B } from './samples-b'

export { CALL, CHILD, SAMPLE_ARGS } from './samples-args'

export const CORE_SAMPLES: CoreSamples = { ...SAMPLES_A, ...SAMPLES_B }
