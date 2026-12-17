import { EStage } from '@dltech/atlas-core'
import type { Plugin } from '@dltech/atlas-plugin-sdk'

import { defineSdkPlugin } from '../define-plugin'
import { localFiles, type WorkspaceFiles } from '../workspace-files'
import { InstructionsDrafts } from './drafts'

export type InstructionsPluginOptions = {
  /** An absolute or projectDirectory-relative boundary; without it the nearest Git root is used. */
  root?: string | undefined
  /** The workspace the plugin reads from; a virtual one replaces local filesystem reads. */
  files?: WorkspaceFiles | undefined
}

const ORDER = { stage: EStage.Observe, nudge: 0 } as const

export const instructionsPlugin = (options: InstructionsPluginOptions = {}): Plugin =>
  defineSdkPlugin({
    name: 'instructions',
    hooks: (ctx) => {
      const drafts = new InstructionsDrafts({
        ctx,
        files: options.files ?? localFiles,
        root: options.root,
      })
      return {
        beforeTurn: [
          {
            name: 'instructions-descent',
            order: ORDER,
            awaited: true,
            run: async ({ projectDirectory }) => ({
              drafts: await drafts.descent(projectDirectory),
            }),
          },
        ],
        afterTool: [
          {
            name: 'instructions-nested',
            order: ORDER,
            awaited: true,
            run: async ({ call, result, projectDirectory }) =>
              result.ok
                ? { drafts: await drafts.nested({ input: call.input, projectDirectory }) }
                : {},
          },
        ],
      }
    },
  })
