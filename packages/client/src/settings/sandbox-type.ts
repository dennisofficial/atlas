import { DEFAULT_SANDBOX_TYPE, ESandboxType } from '@dltech/atlas-core'
import {
  decodeSettingValue,
  EConfigLayer,
  encodeSettingValue,
  type LayeredSettingLayer,
  type SettingScalar,
} from '@dltech/atlas-wire/web'

export const SANDBOX_TYPE_SETTING_KEY = 'sandbox.type'

export const SANDBOX_TYPE_TITLE = 'Instance type'
export const SANDBOX_TYPE_DESCRIPTION =
  'Default for new sessions. Performance gives the sandbox dedicated cores and costs 1.6x a VM. A session keeps its type.'

export const sandboxTypeLabelOf = (type: ESandboxType): string =>
  type === ESandboxType.Performance ? 'Performance' : 'VM'

export const sandboxTypeHintOf = (type: ESandboxType): string =>
  type === ESandboxType.Performance
    ? 'Performance: dedicated cores, steady speed, costs 1.6x a VM'
    : 'VM: shared cores'

export const SANDBOX_TYPE_OPTIONS: readonly { value: ESandboxType; label: string }[] = [
  { value: ESandboxType.Vm, label: sandboxTypeLabelOf(ESandboxType.Vm) },
  { value: ESandboxType.Performance, label: sandboxTypeLabelOf(ESandboxType.Performance) },
]

export const toggledSandboxTypeOf = (type: ESandboxType): ESandboxType =>
  type === ESandboxType.Performance ? ESandboxType.Vm : ESandboxType.Performance

const isSandboxType = (value: unknown): value is ESandboxType =>
  value === ESandboxType.Vm || value === ESandboxType.Performance

const typeOfValue = (value: unknown): ESandboxType =>
  isSandboxType(value) ? value : DEFAULT_SANDBOX_TYPE

const typeOfOwnValue = (value: unknown): ESandboxType | null =>
  isSandboxType(value) ? value : null

const valuesOfLayers = (layers: readonly LayeredSettingLayer[]): ReadonlyMap<string, unknown> => {
  const values = new Map<string, unknown>()
  for (const layer of layers) {
    for (const value of layer.values) values.set(value.key, decodeSettingValue(value.value))
  }
  return values
}

export const sandboxTypeOfLayers = (layers: readonly LayeredSettingLayer[]): ESandboxType =>
  typeOfValue(valuesOfLayers(layers).get(SANDBOX_TYPE_SETTING_KEY))

export const inheritedSandboxTypeOf = ({
  layers,
  own,
}: {
  layers: readonly LayeredSettingLayer[]
  own: EConfigLayer
}): ESandboxType => {
  const ownIndex = layers.findIndex((entry) => entry.layer === own)
  return sandboxTypeOfLayers(ownIndex === -1 ? layers : layers.slice(0, ownIndex))
}

export const ownSandboxTypeOf = (values: ReadonlyMap<string, SettingScalar>): ESandboxType | null =>
  typeOfOwnValue(values.get(SANDBOX_TYPE_SETTING_KEY))

export const sandboxTypeSettingValuesOf = (
  type: ESandboxType | null,
): Record<string, string | null> => ({
  [SANDBOX_TYPE_SETTING_KEY]: type === null ? null : encodeSettingValue(type),
})
