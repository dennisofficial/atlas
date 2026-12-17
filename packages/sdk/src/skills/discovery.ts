import { basename, extname, join, resolve, sep } from 'node:path'

import {
  ESkillOrigin,
  frontmatterOf,
  resolveSkillShadowing,
  skillFrontmatterOf,
  validateSkill,
  type SkillWarning,
} from '@dltech/atlas-plugin-skills/core'

import { workspaceEntry, type WorkspaceFiles } from '../workspace-files'

export const DEFAULT_SKILLS_DIRECTORY = '.agents/skills'

const SKILL_ENTRY = /^skill\.md$/i
const MARKDOWN = '.md'

export type SkillRoot = {
  path: string
  boundary: string
}

export type SkillEntry = {
  name: string
  description: string
  whenToUse: string | undefined
  modelInvocable: boolean
  origin: ESkillOrigin.Repo
  directory: string | null
  entryPath: string
  warnings: readonly SkillWarning[]
}

export const insideOf = (root: string, target: string): boolean =>
  target === root || target.startsWith(`${root}${sep}`)

const childNameOf = (name: string): string | undefined =>
  name === '' || name === '.' || name === '..' || name.includes('/') || name.includes('\\')
    ? undefined
    : name

const namesUnder = async (args: {
  files: WorkspaceFiles
  path: string
}): Promise<readonly string[]> => {
  const names = await args.files.list(args.path).catch(() => [])
  const kept: string[] = []
  for (const name of names) {
    const child = childNameOf(name)
    if (child !== undefined) kept.push(child)
  }
  return kept
}

const entryOf = async (args: {
  files: WorkspaceFiles
  directory: string | null
  entryPath: string
  fallbackName: string
}): Promise<SkillEntry | undefined> => {
  let text: string
  try {
    text = await args.files.readText(args.entryPath)
  } catch {
    return undefined
  }

  const frontmatter = skillFrontmatterOf({
    fields: frontmatterOf(text),
    fallbackName: args.fallbackName,
  })
  return {
    name: frontmatter.name,
    description: frontmatter.description,
    whenToUse: frontmatter.whenToUse,
    modelInvocable: frontmatter.modelInvocable,
    origin: ESkillOrigin.Repo,
    directory: args.directory,
    entryPath: args.entryPath,
    warnings: validateSkill({ frontmatter, directoryName: args.fallbackName }),
  }
}

const skillInDirectoryOf = async (args: {
  files: WorkspaceFiles
  root: string
  directory: string
  fallbackName: string
}): Promise<SkillEntry | undefined> => {
  const entry = (await namesUnder({ files: args.files, path: args.directory })).find((name) =>
    SKILL_ENTRY.test(name),
  )
  if (entry === undefined) return undefined

  const entryPath = join(args.directory, entry)
  const found = await workspaceEntry({ files: args.files, root: args.root, path: entryPath })
  if (found?.kind !== 'file') return undefined

  return entryOf({
    files: args.files,
    directory: args.directory,
    entryPath,
    fallbackName: args.fallbackName,
  })
}

const flatSkillOf = async (args: {
  files: WorkspaceFiles
  root: string
  path: string
  name: string
}): Promise<SkillEntry | undefined> => {
  const extension = extname(args.name)
  if (extension.toLowerCase() !== MARKDOWN) return undefined

  const found = await workspaceEntry({ files: args.files, root: args.root, path: args.path })
  if (found?.kind !== 'file') return undefined

  return entryOf({
    files: args.files,
    directory: null,
    entryPath: args.path,
    fallbackName: basename(args.name, extension),
  })
}

export const skillRootsOf = (args: {
  directories: readonly string[] | undefined
  projectDirectory: string
}): readonly SkillRoot[] => {
  const project = resolve(args.projectDirectory)
  const directories = args.directories ?? [DEFAULT_SKILLS_DIRECTORY]
  return directories.map((directory) => {
    const path = resolve(project, directory)
    return { path, boundary: insideOf(project, path) ? project : path }
  })
}

const skillsUnder = async (
  root: SkillRoot,
  files: WorkspaceFiles,
): Promise<readonly SkillEntry[]> => {
  const rootEntry = await workspaceEntry({ files, root: root.boundary, path: root.path })
  if (rootEntry?.kind !== 'directory') return []

  const found: SkillEntry[] = []
  for (const name of await namesUnder({ files, path: root.path })) {
    const path = join(root.path, name)
    const entry = await workspaceEntry({ files, root: root.boundary, path })
    if (entry === undefined) continue

    if (entry.kind === 'directory') {
      const skill = await skillInDirectoryOf({
        files,
        root: root.boundary,
        directory: path,
        fallbackName: name,
      })
      if (skill !== undefined) found.push(skill)
      continue
    }

    const flat = await flatSkillOf({ files, root: root.boundary, path, name })
    if (flat !== undefined) found.push(flat)
  }
  return found
}

export const discoverSkills = async (args: {
  roots: readonly SkillRoot[]
  files: WorkspaceFiles
}): Promise<readonly SkillEntry[]> => {
  const perRoot = await Promise.all(args.roots.map((root) => skillsUnder(root, args.files)))
  return resolveSkillShadowing(perRoot.flat()).kept
}
