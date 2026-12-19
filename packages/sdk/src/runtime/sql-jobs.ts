import { JobConflictError, type JobLedger, type JobRecord } from '../runtime'
import { RUNTIME_TABLE } from './schema'
import type { SqlRuntimeDriver } from './sql-runtime'

const read = `SELECT j.job_id, j.plan, j.from_seq, j.result, b.inbox_through
  FROM ${RUNTIME_TABLE.job} j
  LEFT JOIN ${RUNTIME_TABLE.jobBoundary} b ON b.job_id = j.job_id
  WHERE j.job_id = ?`
const insert = `INSERT INTO ${RUNTIME_TABLE.job} (job_id, plan, from_seq, result)
  VALUES (?, ?, ?, NULL) ON CONFLICT (job_id) DO NOTHING`
const insertBoundary = `INSERT INTO ${RUNTIME_TABLE.jobBoundary} (job_id, inbox_through)
  VALUES (?, ?) ON CONFLICT (job_id) DO NOTHING`
const settle = `UPDATE ${RUNTIME_TABLE.job} SET result = ? WHERE job_id = ?`

type JobRow = {
  job_id: string
  plan: string
  from_seq: unknown
  result: string | null
  inbox_through?: unknown
}

const recordOf = (row: JobRow): JobRecord => ({
  jobId: row.job_id,
  plan: row.plan,
  fromSeq: Number(row.from_seq),
  ...(row.inbox_through === null || row.inbox_through === undefined
    ? {}
    : { inboxThrough: Number(row.inbox_through) }),
  ...(row.result === null ? {} : { result: JSON.parse(row.result) as unknown }),
})

export const jobLedger = (args: {
  driver: SqlRuntimeDriver
  boot: () => Promise<void>
}): JobLedger => {
  const { driver, boot } = args
  return {
    begin: async (job) => {
      await boot()
      return driver.transaction(async (tx) => {
        await tx.run(insert, [job.jobId, job.plan, job.fromSeq])
        if (job.inboxThrough !== undefined)
          await tx.run(insertBoundary, [job.jobId, job.inboxThrough])
        const row = await tx.get<JobRow>(read, [job.jobId])
        if (row === undefined) throw new Error(`No job record for ${job.jobId}`)
        const record = recordOf(row)
        if (record.plan !== job.plan) throw new JobConflictError(job.jobId)
        return record
      })
    },
    settle: async ({ jobId, result }) => {
      await boot()
      const { changes } = await driver.run(settle, [JSON.stringify(result), jobId])
      if (changes !== 1) throw new Error(`Job ${jobId} is not recorded`)
    },
    read: async (jobId) => {
      await boot()
      const row = await driver.get<JobRow>(read, [jobId])
      return row === undefined ? undefined : recordOf(row)
    },
  }
}
