import { readFile, readdir, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const MODULE_EXTENSIONS = new Set(['.ts', '.js', '.mjs'])

const IGNORED = /\.(test|spec)\./

const DECLARATION = '.d.ts'

const MARKDOWN = '.md'

export const isFile = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isFile()
  } catch {
    return false
  }
}

export const isDirectory = async (path: string): Promise<boolean> => {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

export type FolderFile = { name: string; path: string }

const sortedOf = async (directory: string) => {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
  return [...entries].sort((left, right) => left.name.localeCompare(right.name))
}

const stemOf = (name: string): string => name.slice(0, -extname(name).length)

export const moduleFilesIn = async (directory: string): Promise<readonly FolderFile[]> => {
  const files: FolderFile[] = []
  for (const entry of await sortedOf(directory)) {
    if (!entry.isFile()) continue
    if (!MODULE_EXTENSIONS.has(extname(entry.name))) continue
    if (entry.name.endsWith(DECLARATION) || IGNORED.test(entry.name)) continue
    files.push({ name: stemOf(entry.name), path: join(directory, entry.name) })
  }
  return files
}

export const markdownFilesIn = async (directory: string): Promise<readonly string[]> => {
  const names: string[] = []
  for (const entry of await sortedOf(directory)) {
    if (!entry.isFile() || extname(entry.name) !== MARKDOWN) continue
    names.push(entry.name)
  }
  return names
}

export const readText = async (path: string): Promise<string | undefined> => {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return undefined
  }
}

export const importDefault = async (path: string): Promise<unknown> => {
  const loaded = (await import(pathToFileURL(path).href)) as { default?: unknown }
  return loaded.default
}
