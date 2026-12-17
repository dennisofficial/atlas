import { EContextSlot, EPinnedSlot, type EventDraft, type RecordEvent } from '@dltech/atlas-core'
import {
  nestedDigestOf,
  nestedRecordsContent,
  type NestedInstructionsState,
} from '@dltech/atlas-plugin-instructions/core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import type { WorkspaceFiles } from '../workspace-files'
import {
  boundaryOf,
  descentDirectoriesOf,
  instructionFileOf,
  type InstructionFile,
  nestedDirectoriesOf,
  touchedPathsOf,
} from './files'

const headerOf = (path: string): string =>
  `Contents of ${path} (project instructions, checked into the codebase):`

const descentDraftOf = (args: { path: string; content: string }): EventDraft | undefined => {
  const content = args.content.trim()
  if (content === '') return undefined
  return {
    type: 'context-loaded',
    slot: EPinnedSlot.Instructions,
    key: args.path,
    content: `${headerOf(args.path)}\n\n${content}`,
  }
}

const retirementOf = (key: string): EventDraft => ({
  type: 'context-loaded',
  slot: EPinnedSlot.Instructions,
  key,
  content: '',
})

export class InstructionsDrafts {
  private ready: Promise<void> | undefined
  private readonly shown = new Set<string>()
  private recorded: NestedInstructionsState = {}

  constructor(
    private readonly args: {
      ctx: Pick<PluginPodContext, 'history'>
      files: WorkspaceFiles
      root: string | undefined
    },
  ) {}

  async descent(projectDirectory: string): Promise<readonly EventDraft[]> {
    this.ready = this.readHistory()
    await this.ready
    const boundary = await boundaryOf({
      files: this.args.files,
      directory: projectDirectory,
      root: this.args.root,
    })
    const drafts: EventDraft[] = []
    const seen = new Set<string>()

    for (const directory of descentDirectoriesOf(boundary)) {
      const file = await this.#instructionFile(boundary.root, directory)
      if (file === undefined) continue
      const draft = descentDraftOf(file)
      if (draft === undefined) continue
      seen.add(file.path)
      drafts.push(draft)
    }

    for (const key of this.shown) if (!seen.has(key)) drafts.push(retirementOf(key))
    this.shown.clear()
    for (const key of seen) this.shown.add(key)
    return drafts
  }

  async nested(args: { input: unknown; projectDirectory: string }): Promise<readonly EventDraft[]> {
    this.ready ??= this.readHistory()
    await this.ready
    const boundary = await boundaryOf({
      files: this.args.files,
      directory: args.projectDirectory,
      root: this.args.root,
    })
    const touched = touchedPathsOf({
      input: args.input,
      projectDirectory: boundary.directory,
      root: boundary.root,
    })
    if (touched.length === 0) return []
    const directories = nestedDirectoriesOf({
      root: boundary.root,
      covered: descentDirectoriesOf(boundary),
      touched,
    })

    const drafts: EventDraft[] = []
    for (const directory of directories) {
      const file = await this.#instructionFile(boundary.root, directory)
      if (file === undefined) continue
      const content = file.content.trim()
      if (
        content === '' ||
        nestedRecordsContent({ state: this.recorded, key: file.path, content })
      ) {
        continue
      }
      this.recorded = { ...this.recorded, [file.path]: nestedDigestOf(content) }
      drafts.push({
        type: 'context-loaded',
        slot: EContextSlot.NestedInstructions,
        key: file.path,
        content,
      })
    }
    return drafts
  }

  #instructionFile(root: string, directory: string): Promise<InstructionFile | undefined> {
    return instructionFileOf({ files: this.args.files, root, directory })
  }

  private async readHistory(): Promise<void> {
    this.shown.clear()
    this.recorded = {}
    const events: readonly RecordEvent[] = await this.args.ctx.history().catch(() => [])
    for (const event of events) {
      if (event.type !== 'context-loaded') continue
      if (event.slot === EPinnedSlot.Instructions) {
        if (event.content.trim() === '') this.shown.delete(event.key)
        else this.shown.add(event.key)
      }
      if (event.slot === EContextSlot.NestedInstructions) {
        if (event.content.trim() === '') {
          this.recorded = Object.fromEntries(
            Object.entries(this.recorded).filter(([key]) => key !== event.key),
          )
        } else {
          this.recorded = { ...this.recorded, [event.key]: nestedDigestOf(event.content) }
        }
      }
    }
  }
}
