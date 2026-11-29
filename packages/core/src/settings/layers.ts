export enum ESettingsLayer {
  Default = 'default',
  Cloud = 'cloud',
}

export const DEFAULT_LAYER_ORIGIN = 'built in'

export type SettingsLayerInput = {
  layer: ESettingsLayer
  origin: string
  values: Readonly<Record<string, unknown>>
  origins?: Readonly<Record<string, string>>
}
