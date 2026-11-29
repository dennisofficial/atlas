import { describe, expect, it } from 'bun:test'

import { streamSessionRowSchema, type StreamSessionRow } from '@dltech/atlas-protocol'
import {
  EModelProviderStatus,
  modelsResponseSchema,
  type ModelsResponse,
} from '@dltech/atlas-wire/web'
import { z } from 'zod'

import { modelOptionsOf, modelTriggerLabelOf } from '../../../composer/model-options'
import { memorySyncKv } from '../../../storage/sync-kv'
import { warmCacheOf } from '../../../storage/warm-cache'
import { sessionHeaderOf } from '../session-header'
import { selectionOfSessionRows } from '../session-commands'

const row: StreamSessionRow = {
  sessionId: 'ses_1',
  projectId: null,
  title: 'Hello World Greeting',
  naming: false,
  mainThreadId: 'thr_1',
  createdAt: '2026-11-23T10:00:00.000Z',
  updatedAt: '2026-11-23T10:00:00.000Z',
  archivedAt: null,
  model: { ref: 'claude-opus-4', effort: 'high', fast: false },
}

const models: ModelsResponse = {
  providers: [
    {
      id: 'anthropic',
      label: 'Anthropic',
      status: EModelProviderStatus.Connected,
      live: true,
      models: [
        { id: 'claude-opus-4', label: 'Claude Opus 4', contextWindow: 200_000, efforts: ['high'] },
      ],
    },
  ],
}

const rowsCacheOf = (kv: ReturnType<typeof memorySyncKv>) =>
  warmCacheOf({ kv, key: 'session-rows:u1', schema: z.array(streamSessionRowSchema) })

const modelsCacheOf = (kv: ReturnType<typeof memorySyncKv>) =>
  warmCacheOf({ kv, key: 'models:u1', schema: modelsResponseSchema })

describe('first frame with a warm store', () => {
  it('has a title before the sessions feed answers', () => {
    const kv = memorySyncKv()
    rowsCacheOf(kv).write([row])
    const hydrated = rowsCacheOf(kv).read()
    const summary = hydrated?.find((candidate) => candidate.sessionId === 'ses_1')
    expect(sessionHeaderOf({ summary, fallbackTitle: undefined }).title).toBe(
      'Hello World Greeting',
    )
  })

  it('has no title on a cold store until the feed answers', () => {
    const hydrated = rowsCacheOf(memorySyncKv()).read()
    const summary = hydrated?.find((candidate) => candidate.sessionId === 'ses_1')
    expect(sessionHeaderOf({ summary, fallbackTitle: undefined }).title).toBe('')
  })

  it('replaces the stored title when the feed sends a newer row', () => {
    const kv = memorySyncKv()
    rowsCacheOf(kv).write([row])
    const fresh = [{ ...row, title: 'Renamed' }]
    rowsCacheOf(kv).write(fresh)
    const summary = rowsCacheOf(kv).read()?.[0]
    expect(sessionHeaderOf({ summary, fallbackTitle: undefined }).title).toBe('Renamed')
  })

  it('has the model label before the models request answers', () => {
    const kv = memorySyncKv()
    modelsCacheOf(kv).write(models)
    const stored = modelsCacheOf(kv).read()
    const options = stored === undefined ? [] : modelOptionsOf(stored)
    const selection = selectionOfSessionRows({
      models: options,
      rows: [row],
      sessionId: 'ses_1',
    })
    expect(modelTriggerLabelOf({ models: options, selection })).toBe('Opus 4')
  })
})
