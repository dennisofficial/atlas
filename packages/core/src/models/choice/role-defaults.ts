import type { ModelRef } from '../ref'
import type { EModelRole } from './roles'

export const ROLE_DEFAULT_REFS: Partial<Record<EModelRole, ModelRef>> = {
  advisor: { providerId: 'anthropic', modelId: 'claude-fable-5-2' },
}
