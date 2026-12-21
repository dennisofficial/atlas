import type { ThreadOwner } from '@dltech/atlas-control/postgres'
import {
  claimEffectReceiptIn,
  completeEffectReceiptIn,
  type Db,
  type EffectReceiptKey,
  type EffectReceiptResult,
} from '@dltech/atlas-db'
import type { PodControlClient } from '@dltech/atlas-host'
import { z } from 'zod'
import type { ArtifactsPort } from './artifacts-port'
import { receiptOf } from './control-receipt'

const podArtifactSchema = z.strictObject({
  name: z.string(),
  subdomain: z.string(),
  url: z.string(),
})

const uploadSchema = z.strictObject({
  path: z.string(),
  tree: z.enum(['src', 'dist']),
  url: z.string(),
})

const publishSchema = z.strictObject({
  artifactId: z.string(),
  version: z.number().int().positive(),
  uploads: z.array(uploadSchema).readonly(),
  previewUploadUrl: z.string().optional(),
})

const dataEntrySchema = z.strictObject({
  key: z.string(),
  size: z.number().int().nonnegative(),
  updatedAt: z.string(),
})

const onceOf = async <T>(args: {
  db: Db
  receipt: EffectReceiptKey | undefined
  decode: (result: unknown) => T
  encode: (value: T) => EffectReceiptResult
  run: () => Promise<T>
}): Promise<T> => {
  if (args.receipt === undefined) return await args.run()
  const receipt = args.receipt
  const claim = await args.db.transaction(
    async (tx) => await claimEffectReceiptIn({ tx, ...receipt }),
  )
  if (claim.kind === 'replayed' && claim.result !== null) return args.decode(claim.result)
  const value = await args.run()
  await args.db.transaction(
    async (tx) => await completeEffectReceiptIn({ tx, ...receipt, result: args.encode(value) }),
  )
  return value
}

export const localArtifactsOf = (args: {
  db: Db
  artifacts: ArtifactsPort | undefined
  ownerOf: (threadId: string) => Promise<ThreadOwner>
}): PodControlClient['artifacts'] => {
  const port = (): ArtifactsPort => {
    if (args.artifacts === undefined) throw new Error('this session cannot reach artifacts')
    return args.artifacts
  }
  const userIdOf = async (threadId: string): Promise<string> =>
    (await args.ownerOf(threadId)).userId

  const once = async <T>(call: {
    threadId: string
    stepKey?: string | undefined
    decode: (result: unknown) => T
    encode: (value: T) => EffectReceiptResult
    run: (userId: string) => Promise<T>
  }): Promise<T> => {
    const userId = await userIdOf(call.threadId)
    return await onceOf({
      db: args.db,
      receipt: receiptOf(call),
      decode: call.decode,
      encode: call.encode,
      run: async () => await call.run(userId),
    })
  }

  return {
    list: async ({ threadId }) => await port().list({ userId: await userIdOf(threadId) }),
    create: async ({ threadId, stepKey, name }) =>
      await once({
        threadId,
        stepKey,
        decode: (result) => podArtifactSchema.parse(result),
        encode: (artifact) => ({ ...artifact }),
        run: async (userId) => await port().create({ userId, name }),
      }),
    beginPublish: async ({ threadId, stepKey, name, files }) =>
      await once({
        threadId,
        stepKey,
        decode: (result) => publishSchema.parse(result),
        encode: ({ artifactId, version, uploads, previewUploadUrl }) => ({
          artifactId,
          version,
          uploads: [...uploads],
          ...(previewUploadUrl === undefined ? {} : { previewUploadUrl }),
        }),
        run: async (userId) => await port().beginPublish({ userId, name, files }),
      }),
    commitPublish: async ({ threadId, stepKey, commit }) =>
      await once({
        threadId,
        stepKey,
        decode: (result) => podArtifactSchema.parse(result),
        encode: (artifact) => ({ ...artifact }),
        run: async (userId) => await port().commitPublish({ userId, commit }),
      }),
    source: async ({ threadId, name }) =>
      await port().source({ userId: await userIdOf(threadId), name }),
    delete: async ({ threadId, stepKey, name }) =>
      await once({
        threadId,
        stepKey,
        decode: (result) => podArtifactSchema.parse(result),
        encode: (artifact) => ({ ...artifact }),
        run: async (userId) => await port().delete({ userId, name }),
      }),
    data: {
      list: async ({ threadId, name, prefix }) =>
        await port().data.list({ userId: await userIdOf(threadId), name, prefix }),
      get: async ({ threadId, name, key }) =>
        await port().data.get({ userId: await userIdOf(threadId), name, key }),
      set: async ({ threadId, stepKey, name, key, value }) =>
        await once({
          threadId,
          stepKey,
          decode: (result) => dataEntrySchema.parse(result),
          encode: (entry) => ({ ...entry }),
          run: async (userId) => await port().data.set({ userId, name, key, value }),
        }),
      delete: async ({ threadId, stepKey, name, key }) =>
        await once({
          threadId,
          stepKey,
          decode: (result) => z.boolean().parse(result),
          encode: (deleted) => deleted,
          run: async (userId) => await port().data.delete({ userId, name, key }),
        }),
    },
  }
}
