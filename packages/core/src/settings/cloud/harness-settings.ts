import { z } from 'zod'

import { PINNED_MODELS_FALLBACK, pinnedModelsSettingSchema } from './pinned-models'

import { ESettingConsumer, prefixEntry, settingEntry } from './setting-entry'
import {
  EClassifierModeWire,
  DEFAULT_IMAGE_MODEL_WIRE,
  EEffortLevel,
  effortOrInheritSchema,
  effortSchema,
  EImageModelWire,
  EVerdictTiming,
  modelRefSettingSchema,
  DEFAULT_SANDBOX_DISK_GB,
  sandboxDiskGbSchema,
  sandboxMemoryGbSchema,
  sandboxVcpusSchema,
} from './setting-enums'

export const PR_EDIT_MUTED_AUTHORS_WIRE_FALLBACK = 'vercel, github-actions, netlify, mintlify'

export const HARNESS_SETTING_ENTRIES = [
  settingEntry({
    key: 'model.id',
    schema: modelRefSettingSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'classifier.model',
    schema: modelRefSettingSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.effort',
    schema: effortSchema,
    fallback: EEffortLevel.Medium,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.fast',
    schema: z.boolean(),
    fallback: false,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'agents.subagentModel',
    schema: modelRefSettingSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'agents.subagentEffort',
    schema: effortOrInheritSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'sandbox.vcpus',
    schema: sandboxVcpusSchema,
    fallback: 2,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'sandbox.memoryGb',
    schema: sandboxMemoryGbSchema,
    fallback: 4,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'sandbox.diskGb',
    schema: sandboxDiskGbSchema,
    fallback: DEFAULT_SANDBOX_DISK_GB,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'experimental.grillingCeremony',
    schema: z.boolean(),
    fallback: false,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.favourites',
    schema: pinnedModelsSettingSchema,
    fallback: PINNED_MODELS_FALLBACK,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'github.prEvents.verdictTiming',
    schema: z.enum(EVerdictTiming),
    fallback: EVerdictTiming.FailFast,
    consumer: ESettingConsumer.Api,
  }),
  settingEntry({
    key: 'github.prEvents.editMutedAuthors',
    schema: z.string(),
    fallback: PR_EDIT_MUTED_AUTHORS_WIRE_FALLBACK,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'github.prEvents.editUrgentAuthors',
    schema: z.string(),
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'classifier.mode',
    schema: z.enum(EClassifierModeWire),
    fallback: EClassifierModeWire.Shadow,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'images.model',
    schema: z.enum(EImageModelWire),
    fallback: DEFAULT_IMAGE_MODEL_WIRE,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'skills.suggest',
    schema: z.boolean(),
    fallback: true,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'context.autoRotate',
    schema: z.number().int().min(0).max(100),
    fallback: 85,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'context.rotateAutomatically',
    schema: z.boolean(),
    fallback: false,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'context.autoSummary',
    schema: z.boolean(),
    fallback: true,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'context.summaryAt',
    schema: z.number().int().min(0).max(1000),
    fallback: 400,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'context.subAgentNudgeAt',
    schema: z.number().int().min(0).max(1000),
    fallback: 300,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'context.subAgentRotateAt',
    schema: z.number().int().min(0).max(1000),
    fallback: 500,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'context.teammateNudgeAt',
    schema: z.number().int().min(0).max(1000),
    fallback: 300,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'context.teammateRotateAt',
    schema: z.number().int().min(0).max(1000),
    fallback: 500,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'context.mainNudgeAt',
    schema: z.number().int().min(0).max(1000),
    fallback: 300,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'context.mainRotateAt',
    schema: z.number().int().min(0).max(1000),
    fallback: 500,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.quickModel',
    schema: modelRefSettingSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.compactionModel',
    schema: modelRefSettingSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.quickEffort',
    schema: effortOrInheritSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.quickFast',
    schema: z.boolean(),
    fallback: false,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.compactionEffort',
    schema: effortOrInheritSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.compactionFast',
    schema: z.boolean(),
    fallback: false,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.advisorModel',
    schema: modelRefSettingSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.advisorEffort',
    schema: effortOrInheritSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'model.advisorFast',
    schema: z.boolean(),
    fallback: false,
    consumer: ESettingConsumer.Harness,
  }),
  settingEntry({
    key: 'agents.subagentFast',
    schema: z.boolean(),
    fallback: false,
    consumer: ESettingConsumer.Harness,
  }),
]

export const HARNESS_SETTING_PREFIXES = [
  prefixEntry({
    prefix: 'agents.type.',
    schema: modelRefSettingSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  prefixEntry({
    prefix: 'agents.type.',
    suffix: '.effort',
    schema: effortOrInheritSchema,
    fallback: '',
    consumer: ESettingConsumer.Harness,
  }),
  prefixEntry({
    prefix: 'agents.type.',
    suffix: '.fast',
    schema: z.boolean(),
    fallback: false,
    consumer: ESettingConsumer.Harness,
  }),
]
