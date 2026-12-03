import { formatDataValue } from '@dltech/atlas-client/artifacts'
import type { JsonValue } from '@dltech/atlas-core'

export const loadedDataDraftOf = ({ found }: { found: { value: JsonValue } | null }): string =>
  found === null ? '' : formatDataValue(found.value)
