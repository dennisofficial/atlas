const LEADING_DELAYS_MS: readonly number[] = [1_000, 1_000, 2_000]
const STEADY_DELAY_MS = 3_000
const EXEC_RETRY_ATTEMPTS = 21

export type Agent37RetryPolicy = { attempts: number; delayMs?: number | undefined }

export const agent37RetryDelayMs = (attempt: number): number =>
  LEADING_DELAYS_MS[attempt - 1] ?? STEADY_DELAY_MS

export const agent37RetryDelayOf = (args: {
  policy: Agent37RetryPolicy
  attempt: number
}): number => args.policy.delayMs ?? agent37RetryDelayMs(args.attempt)

// https://www.agent37.com/docs/agents-api/exec — a `409 try_again` follows a checkpoint or a host
// move and usually clears within a minute, so an ordinary call spans one: 20 waits of 1, 1, 2 and
// then 3 seconds add up to 55 s. A wake passes `retryUntil` instead: a slow host move took 89 s,
// so its retries last until the wake deadline.
export const agent37ExecRetry: Agent37RetryPolicy = { attempts: EXEC_RETRY_ATTEMPTS }
