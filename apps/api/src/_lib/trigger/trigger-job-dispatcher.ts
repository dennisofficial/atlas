import type { AnyTask } from '@trigger.dev/sdk'
import { TriggerClient } from '@trigger.dev/sdk'
import { type JobDispatch, JobDispatchError, JobDispatcher } from '../../_core/ports/job-dispatcher'

export const DISPATCH_TIMEOUT_MS = 10_000

const withTimeout = <T>({
  promise,
  timeoutMs,
}: {
  promise: Promise<T>
  timeoutMs: number
}): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`trigger call timed out after ${timeoutMs}ms`)),
      timeoutMs,
    )
    promise.then(resolve, reject).finally(() => clearTimeout(timer))
  })

export class TriggerJobDispatcher extends JobDispatcher {
  private readonly client: TriggerClient
  private readonly timeoutMs: number

  constructor({ secretKey, timeoutMs }: { secretKey: string; timeoutMs?: number }) {
    super()
    this.client = new TriggerClient({ accessToken: secretKey })
    this.timeoutMs = timeoutMs ?? DISPATCH_TIMEOUT_MS
  }

  async dispatch<TTask extends AnyTask>({
    task,
    payload,
    idempotencyKey,
    tags,
    delay,
  }: JobDispatch<TTask>): Promise<{ runId: string }> {
    try {
      const validated = task.schema.parse(payload)
      const handle = await withTimeout({
        promise: this.client.tasks.trigger<TTask>(task.id, validated, {
          idempotencyKey,
          ...(tags === undefined ? {} : { tags }),
          ...(delay === undefined ? {} : { delay }),
        }),
        timeoutMs: this.timeoutMs,
      })
      return { runId: handle.id }
    } catch (cause) {
      throw new JobDispatchError({ taskId: task.id, cause })
    }
  }
}
