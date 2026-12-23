import { TreeSitterClient } from '@opentui/core'
import { frameSettled, type Capturable } from '../../__tests__/waiting'

const CEILING_MS = 10_000

const QUIET_FRAMES = 3

const highlightOnce = TreeSitterClient.prototype.highlightOnce

let inFlight = 0

TreeSitterClient.prototype.highlightOnce = async function (content, filetype) {
  inFlight += 1
  try {
    return await highlightOnce.call(this, content, filetype)
  } finally {
    inFlight -= 1
  }
}

/** Resolves once every highlight the screen asked for has landed, however slow the worker is. */
export async function highlightsSettled(setup: Capturable): Promise<void> {
  const deadline = Date.now() + CEILING_MS
  let quiet = 0
  while (quiet < QUIET_FRAMES) {
    if (Date.now() >= deadline) {
      throw new Error(`${inFlight} highlights still in flight after ${CEILING_MS} ms`)
    }
    await frameSettled({ setup, within: CEILING_MS })
    quiet = inFlight === 0 ? quiet + 1 : 0
  }
}
