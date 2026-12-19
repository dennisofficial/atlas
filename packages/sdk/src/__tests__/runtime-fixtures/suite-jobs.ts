import { expect, test } from 'bun:test'

import { JobConflictError } from '../../runtime'

import { type Backend, captured, threadOf } from './backends'

export const jobTests = (backend: Backend): void => {
  test('records one job once and returns the result a retry needs', async () => {
    const runtime = backend.make()
    const jobs = runtime.jobs
    if (jobs === undefined) throw new Error(`${backend.name} has no job ledger`)
    const jobId = threadOf(`${backend.name}-job-record`)
    const result = { status: 'completed', text: 'done' }
    try {
      const first = await jobs.begin({ jobId, plan: '{"work":"one"}', fromSeq: 0 })
      expect(first).toEqual({ jobId, plan: '{"work":"one"}', fromSeq: 0 })
      expect(await jobs.read(jobId)).toEqual(first)

      await jobs.settle({ jobId, result })
      const again = await jobs.begin({ jobId, plan: '{"work":"one"}', fromSeq: 7 })
      expect(again).toEqual({ jobId, plan: '{"work":"one"}', fromSeq: 0, result })

      const reopened = backend.make()
      try {
        expect(await reopened.jobs?.read(jobId)).toEqual(again)
      } finally {
        await reopened.close()
      }
    } finally {
      await runtime.close()
    }
  })

  test('refuses a job id that is reused for different work', async () => {
    const runtime = backend.make()
    const jobs = runtime.jobs
    if (jobs === undefined) throw new Error(`${backend.name} has no job ledger`)
    const jobId = threadOf(`${backend.name}-job-conflict`)
    try {
      await jobs.begin({ jobId, plan: '{"work":"one"}', fromSeq: 0 })
      const failure = await captured(() =>
        jobs.begin({ jobId, plan: '{"work":"two"}', fromSeq: 0 }),
      )
      expect(failure).toBeInstanceOf(JobConflictError)
    } finally {
      await runtime.close()
    }
  })

  test('refuses to settle a job it never recorded', async () => {
    const runtime = backend.make()
    const jobs = runtime.jobs
    if (jobs === undefined) throw new Error(`${backend.name} has no job ledger`)
    const jobId = threadOf(`${backend.name}-job-missing`)
    try {
      const failure = await captured(() => jobs.settle({ jobId, result: { status: 'idle' } }))
      expect(failure).toBeInstanceOf(Error)
    } finally {
      await runtime.close()
    }
  })
}
