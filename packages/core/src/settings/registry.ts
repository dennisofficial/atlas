import { APPEARANCE_ROWS } from './appearance-rows'
import { ESettingPage, type SettingDefinition, type SettingPage } from './definition'
import { EXPERIMENTAL_ROWS } from './experimental-rows'
import { GENERAL_ROWS } from './general-rows'
import { MODEL_PAGE_ROWS } from './model-page-rows'
import { SPEECH_ROWS } from './speech-rows'
import { ESettingId } from './setting-id'
import { TOOL_ROWS } from './tool-rows'
import { ESettingKind } from './value'

export { DEFAULT_EFFORT, EFFORT_OPTIONS } from './model-page-rows'
export { ESettingId } from './setting-id'

export const SETTING_PAGES: readonly SettingPage[] = [
  { id: ESettingPage.General, label: 'general' },
  { id: ESettingPage.Models, label: 'models' },
  { id: ESettingPage.Appearance, label: 'appearance' },
  { id: ESettingPage.Experimental, label: 'experimental' },
  { id: ESettingPage.Cloud, label: 'cloud' },
]

export const ATLAS_SETTINGS: readonly SettingDefinition[] = [
  ...GENERAL_ROWS,
  ...TOOL_ROWS,
  ...SPEECH_ROWS,
  ...APPEARANCE_ROWS,
  ...MODEL_PAGE_ROWS,
  ...EXPERIMENTAL_ROWS,
]

const NON_CHAT_MODEL_SETTING_IDS: ReadonlySet<string> = new Set([ESettingId.ClassifierModel])

export const isChatModelSetting = (definition: SettingDefinition): boolean =>
  definition.kind === ESettingKind.Model && !NON_CHAT_MODEL_SETTING_IDS.has(definition.id)
