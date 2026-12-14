import { describe, expect, it } from 'bun:test'

import { ECloudSyncKey, type CloudSynced } from '@dltech/atlas-core'
import { ECloudSyncPhase, ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'
import { ECloudSetting } from '@dltech/atlas-plugin-sdk'

import { cloudSyncOf, cloudVersionsReaderOf } from '../cloud-sync'
import { EProjectFileState, type ProjectFileOutcome } from '../project-files'

const WRITTEN: ProjectFileOutcome[] = [{ path: '.env', state: EProjectFileState.Written }]

const rigOf = (
  args: { versions?: { files: string; signing: string } | undefined; trace?: RecordingTracer } = {},
) => {
  const log: string[] = []
  let mounted: readonly ProjectFileOutcome[] = []
  const state = { versions: args.versions, failFiles: false, failSigning: false }
  const sync = cloudSyncOf({
    versions: async () => state.versions,
    mountFiles: async ({ version }) => {
      log.push(`mount ${version}`)
      if (state.failFiles) throw new Error('the sandbox did not answer')
      return WRITTEN
    },
    rewriteSigning: async ({ version }) => {
      log.push(`sign ${version}`)
      if (state.failSigning) throw new Error('disk full')
    },
    onFilesMounted: (outcomes) => {
      mounted = outcomes
    },
    trace: args.trace,
  })
  return { sync, log, state, mounted: () => mounted }
}

const recordedAt = (args: { files?: string; signing?: string }): CloudSynced => ({
  ...(args.files === undefined
    ? {}
    : { [ECloudSyncKey.Files]: { version: args.files, detail: WRITTEN } }),
  ...(args.signing === undefined ? {} : { [ECloudSyncKey.Signing]: { version: args.signing } }),
})

describe('cloud sync at turn start', () => {
  it('mounts the files once and answers the new version when it changed', async () => {
    const { sync, log, mounted } = rigOf({ versions: { files: '2:20', signing: '1:1' } })
    const changed = await sync({
      recorded: recordedAt({ files: '1:10', signing: '1:1' }),
      podReady: true,
    })
    expect(log).toEqual(['mount 2:20'])
    expect(changed).toEqual({ [ECloudSyncKey.Files]: { version: '2:20', detail: WRITTEN } })
    expect(mounted()).toEqual(WRITTEN)
  })

  it('does nothing and answers nothing when both versions match the record', async () => {
    const { sync, log } = rigOf({ versions: { files: '1:10', signing: '1:1' } })
    expect(
      await sync({ recorded: recordedAt({ files: '1:10', signing: '1:1' }), podReady: true }),
    ).toBeUndefined()
    expect(log).toEqual([])
  })

  it('rewrites the signing key files once when the key version changed', async () => {
    const { sync, log } = rigOf({ versions: { files: '1:10', signing: '2:9' } })
    const changed = await sync({
      recorded: recordedAt({ files: '1:10', signing: '1:1' }),
      podReady: true,
    })
    expect(log).toEqual(['sign 2:9'])
    expect(changed).toEqual({ [ECloudSyncKey.Signing]: { version: '2:9' } })
  })

  it('pushes both when neither was recorded', async () => {
    const { sync, log } = rigOf({ versions: { files: '1:10', signing: '1:1' } })
    const changed = await sync({ recorded: {}, podReady: true })
    expect(log).toEqual(['mount 1:10', 'sign 1:1'])
    expect(Object.keys(changed ?? {}).sort()).toEqual([ECloudSyncKey.Files, ECloudSyncKey.Signing])
  })

  it('fills the notice from the record without a read or a pod call while the pod is down', async () => {
    let reads = 0
    const log: string[] = []
    let mounted: readonly ProjectFileOutcome[] = []
    const sync = cloudSyncOf({
      versions: async () => {
        reads += 1
        return { files: '9:9', signing: '9:9' }
      },
      mountFiles: async () => {
        log.push('mount')
        return []
      },
      rewriteSigning: async () => {
        log.push('sign')
      },
      onFilesMounted: (outcomes) => {
        mounted = outcomes
      },
    })
    expect(await sync({ recorded: recordedAt({ files: '1:10' }), podReady: false })).toBeUndefined()
    expect(mounted).toEqual(WRITTEN)
    expect(reads).toBe(0)
    expect(log).toEqual([])
  })

  it('fills the notice from the record when the version still matches', async () => {
    const { sync, mounted } = rigOf({ versions: { files: '1:10', signing: '1:1' } })
    await sync({ recorded: recordedAt({ files: '1:10', signing: '1:1' }), podReady: true })
    expect(mounted()).toEqual(WRITTEN)
  })

  it('answers nothing when the versions cannot be read', async () => {
    const { sync, log } = rigOf({ versions: undefined })
    expect(await sync({ recorded: {}, podReady: true })).toBeUndefined()
    expect(log).toEqual([])
  })

  it('records only what succeeded, so a failed mount is tried again next turn', async () => {
    const { sync, state } = rigOf({ versions: { files: '2:20', signing: '2:9' } })
    state.failFiles = true
    const changed = await sync({
      recorded: recordedAt({ files: '1:10', signing: '1:1' }),
      podReady: true,
    })
    expect(changed).toEqual({ [ECloudSyncKey.Signing]: { version: '2:9' } })
  })

  it('ignores a malformed recorded detail', async () => {
    const { sync, mounted } = rigOf({ versions: { files: '1:10', signing: '1:1' } })
    await sync({
      recorded: {
        [ECloudSyncKey.Files]: { version: '1:10', detail: 'nope' },
        [ECloudSyncKey.Signing]: { version: '1:1' },
      },
      podReady: true,
    })
    expect(mounted()).toEqual([])
  })
})

describe('cloud sync spans', () => {
  const phasesOf = (trace: RecordingTracer) =>
    trace.named(ESpan.CloudSync).map((span) => ({
      phase: span.fields.phase,
      parent: span.parent?.name,
      errorClass: span.errorClass,
    }))

  it('records only the versions read when nothing changed', async () => {
    const trace = new RecordingTracer()
    const { sync } = rigOf({ versions: { files: '1:10', signing: '1:1' }, trace })
    await trace.span({
      name: ESpan.Hook,
      root: true,
      run: () => sync({ recorded: recordedAt({ files: '1:10', signing: '1:1' }), podReady: true }),
    })
    expect(phasesOf(trace)).toEqual([
      { phase: ECloudSyncPhase.Versions, parent: ESpan.Hook, errorClass: undefined },
    ])
  })

  it('records the files mount and the signing rewrite, with the class of a failure', async () => {
    const trace = new RecordingTracer()
    const { sync, state } = rigOf({ versions: { files: '2:20', signing: '2:9' }, trace })
    state.failFiles = true
    await trace.span({
      name: ESpan.Hook,
      root: true,
      run: () => sync({ recorded: recordedAt({ files: '1:10', signing: '1:1' }), podReady: true }),
    })
    expect(phasesOf(trace)).toEqual([
      { phase: ECloudSyncPhase.Versions, parent: ESpan.Hook, errorClass: undefined },
      { phase: ECloudSyncPhase.Files, parent: ESpan.Hook, errorClass: 'Error' },
      { phase: ECloudSyncPhase.Signing, parent: ESpan.Hook, errorClass: undefined },
    ])
  })
})

describe('cloudVersionsReaderOf', () => {
  it('picks the files and signing versions out of the settings versions', async () => {
    const read = cloudVersionsReaderOf({
      read: async () => ({
        [ECloudSetting.McpServers]: 'a',
        [ECloudSetting.Skills]: 'b',
        [ECloudSetting.PersonalInstructions]: 'c',
        [ECloudSetting.Files]: '3:30',
        [ECloudSetting.Signing]: '1:5',
      }),
    })
    expect(await read?.()).toEqual({ files: '3:30', signing: '1:5' })
  })

  it('answers undefined when the read fails, and has no reader without a source', async () => {
    const read = cloudVersionsReaderOf({
      read: async () => {
        throw new Error('control plane down')
      },
    })
    expect(await read?.()).toBeUndefined()
    expect(cloudVersionsReaderOf({ read: undefined })).toBeUndefined()
  })
})
