import { join } from 'node:path'

import { markdownFilesIn, readText } from './files'

const ROOT_FILE = 'instructions.md'

export const INSTRUCTIONS_DIRECTORY = 'instructions'

const partsOf = async (directory: string): Promise<readonly string[]> => {
  const root = await readText(join(directory, ROOT_FILE))
  const names = await markdownFilesIn(join(directory, INSTRUCTIONS_DIRECTORY))
  const extras = await Promise.all(
    names.map((name) => readText(join(directory, INSTRUCTIONS_DIRECTORY, name))),
  )
  return [root ?? '', ...extras.map((text) => text ?? '')]
}

export const readInstructions = async (directory: string): Promise<string | undefined> => {
  const parts = (await partsOf(directory)).map((part) => part.trim()).filter((part) => part !== '')
  return parts.length === 0 ? undefined : parts.join('\n\n')
}
