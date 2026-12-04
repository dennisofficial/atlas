import { join } from 'node:path'

import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { ECallStatus } from '@dltech/atlas-protocol'

import type { SavedResult } from './render'

export const MCP_RESULTS_DIRECTORY = 'mcp-results'

const ATLAS_SESSION_DIR_ENV = 'ATLAS_SESSION_DIR'

const UNSAFE_NAME_CHARACTERS = /[^A-Za-z0-9._-]+/g

export type ResultSaver = (args: {
  name: string
  text: string
  signal?: AbortSignal | undefined
}) => Promise<SavedResult>

export const fileNameOf = (name: string): string =>
  `${name.replace(UNSAFE_NAME_CHARACTERS, '-')}.txt`

export const resultSaverOf =
  (ctx: Pick<PluginPodContext, 'env' | 'call'>): ResultSaver =>
  async ({ name, text, signal }) => {
    const sessionDir = (await ctx.env?.())?.[ATLAS_SESSION_DIR_ENV]
    if (sessionDir === undefined || sessionDir === '')
      return { ok: false, reason: 'this session has no directory to save it in' }

    const directory = join(sessionDir, MCP_RESULTS_DIRECTORY)
    const options = signal === undefined ? {} : { signal }
    const made = await ctx.call({ op: 'mkdir', path: directory }, options)
    if (made.status === ECallStatus.Failed)
      return { ok: false, reason: `could not create ${directory}: ${made.error.message}` }

    const path = join(directory, fileNameOf(name))
    const written = await ctx.call({ op: 'writeFile', path, content: text }, options)
    if (written.status === ECallStatus.Failed)
      return { ok: false, reason: `could not write ${path}: ${written.error.message}` }

    return { ok: true, path }
  }
