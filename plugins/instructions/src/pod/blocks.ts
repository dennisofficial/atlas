import { join } from 'node:path'

import { INSTRUCTION_FILE } from './sources'

export const PERSONAL_HEADER =
  "The operator's personal instructions from Atlas Cloud. They apply to every project:"

export const GROUP_HEADER =
  "The operator's project group instructions from Atlas Cloud. They apply to every project in the group:"

export const PROJECT_HEADER =
  "The operator's project instructions from Atlas Cloud. They apply to every thread of this project:"

export const projectHeader = (path: string): string =>
  `Contents of ${path} (project instructions, checked into the codebase):`

export const blockOf = (args: { header: string; content: string }): string | null => {
  const content = args.content.trim()
  return content === '' ? null : `${args.header}\n\n${content}`
}

export const instructionPathOf = (directory: string): string => join(directory, INSTRUCTION_FILE)
