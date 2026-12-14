import { ECloudSyncKey, type CloudSyncEntry, type CloudSynced } from '@dltech/atlas-core'
import { ECloudSetting } from '@dltech/atlas-plugin-sdk'
import {
  ECloudSyncPhase,
  ESpan,
  logFieldsOf,
  spanWith,
  type LogPort,
  type TracePort,
} from '@dltech/atlas-observability'
import { z } from 'zod'

import { EProjectFileState, type ProjectFileOutcome } from './project-files'

export type CloudVersions = { files: string; signing: string }

export type CloudVersionsReader = () => Promise<CloudVersions | undefined>

const outcomesSchema = z.array(
  z.object({
    path: z.string(),
    state: z.enum(EProjectFileState),
    reason: z.string().optional(),
  }),
)

export const cloudVersionsReaderOf = (args: {
  read: (() => Promise<Readonly<Record<ECloudSetting, string>>>) | undefined
  log?: LogPort | undefined
}): CloudVersionsReader | undefined => {
  const { read } = args
  if (read === undefined) return undefined
  return async () => {
    try {
      const versions = await read()
      return {
        files: versions[ECloudSetting.Files],
        signing: versions[ECloudSetting.Signing],
      }
    } catch (error) {
      args.log?.warn({
        source: 'runtime.cloud-sync',
        message: 'reading the Cloud file and signing key versions failed',
        ...logFieldsOf({ error }),
      })
      return undefined
    }
  }
}

export const cloudSyncOf = (args: {
  versions: CloudVersionsReader
  mountFiles(args: { version: string }): Promise<readonly ProjectFileOutcome[]>
  rewriteSigning(args: { version: string }): Promise<void>
  onFilesMounted(outcomes: readonly ProjectFileOutcome[]): void
  log?: LogPort | undefined
  trace?: TracePort | undefined
}): ((args: { recorded: CloudSynced; podReady: boolean }) => Promise<CloudSynced | undefined>) => {
  const phased = <T>(phase: ECloudSyncPhase, run: () => Promise<T>): Promise<T> =>
    spanWith(args.trace, { name: ESpan.CloudSync, fields: { phase }, run })
  const attempt = async (push: {
    what: string
    phase: ECloudSyncPhase
    work: () => Promise<void>
  }): Promise<boolean> => {
    try {
      await phased(push.phase, push.work)
      return true
    } catch (error) {
      args.log?.error({
        source: 'runtime.cloud-sync',
        message: `pushing the changed Cloud ${push.what} to the sandbox failed; the next turn tries again`,
        ...logFieldsOf({ error }),
      })
      return false
    }
  }
  return async ({ recorded, podReady }) => {
    const files = recorded[ECloudSyncKey.Files]
    const known = outcomesSchema.safeParse(files?.detail)
    if (known.success) {
      args.onFilesMounted(
        known.data.map(({ path, state, reason }) =>
          reason === undefined ? { path, state } : { path, state, reason },
        ),
      )
    }
    if (!podReady) return undefined
    const current = await phased(ECloudSyncPhase.Versions, args.versions)
    if (current === undefined) return undefined
    const changed: Partial<Record<ECloudSyncKey, CloudSyncEntry>> = {}
    if (files?.version !== current.files) {
      const version = current.files
      await attempt({
        what: 'files',
        phase: ECloudSyncPhase.Files,
        work: async () => {
          const outcomes = await args.mountFiles({ version })
          args.onFilesMounted(outcomes)
          changed[ECloudSyncKey.Files] = { version, detail: outcomes }
        },
      })
    }
    if (recorded[ECloudSyncKey.Signing]?.version !== current.signing) {
      const version = current.signing
      await attempt({
        what: 'signing key',
        phase: ECloudSyncPhase.Signing,
        work: async () => {
          await args.rewriteSigning({ version })
          changed[ECloudSyncKey.Signing] = { version }
        },
      })
    }
    return Object.keys(changed).length === 0 ? undefined : changed
  }
}
