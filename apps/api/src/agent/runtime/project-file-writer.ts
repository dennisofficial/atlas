import { dirname } from 'node:path'

import type { FileSystemPort, ProcessPort } from '@dltech/atlas-core'

import { isTracked, repositoryFactsOf, type RepositoryFacts } from './project-file-git'
import {
  EProjectFileState,
  projectFilePlanOf,
  type ProjectFileOutcome,
  type ProjectFileRoots,
  type ProjectFileWrite,
  type ScopedFileMount,
} from './project-files'

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'it failed for a reason it did not name'

const TEMPORARY_GLOB = '.atlas-*.tmp'

const excludeLineOf = (relativePath: string): string =>
  `/${relativePath
    .replace(/[\\*?[]/g, (character) => `\\${character}`)
    .replace(/^[#!]/, (character) => `\\${character}`)
    .replace(/ +$/, (spaces) => spaces.replace(/ /g, '\\ '))}`

const excludeLocally = async (args: {
  files: FileSystemPort
  excludeFile: string | null
  relativePaths: readonly string[]
}): Promise<void> => {
  if (args.excludeFile === null) throw new Error('git did not name its exclude file')
  const existing = await args.files.readFile({ path: args.excludeFile }).catch(() => '')
  const present = new Set(existing.split('\n').map((entry) => entry.replace(/\r$/, '')))
  const missing = [...new Set([TEMPORARY_GLOB, ...args.relativePaths.map(excludeLineOf)])].filter(
    (line) => !present.has(line),
  )
  if (missing.length === 0) return
  await args.files.mkdir({ path: dirname(args.excludeFile) })
  const separator = existing === '' || existing.endsWith('\n') ? '' : '\n'
  await args.files.writeFile({
    path: args.excludeFile,
    content: `${existing}${separator}${missing.map((line) => `${line}\n`).join('')}`,
  })
}

const writeAtomically = async (args: {
  files: FileSystemPort
  write: ProjectFileWrite
}): Promise<void> => {
  await args.files.mkdir({ path: dirname(args.write.target) })
  await args.files.writeFile({
    path: args.write.target,
    content: args.write.contents,
    mode: args.write.mode,
    atomic: true,
  })
}

const writeOne = async (args: {
  files: FileSystemPort
  write: ProjectFileWrite
}): Promise<ProjectFileOutcome> => {
  try {
    await writeAtomically({ files: args.files, write: args.write })
    return { path: args.write.path, state: EProjectFileState.Written }
  } catch (error) {
    return { path: args.write.path, state: EProjectFileState.Failed, reason: messageOf(error) }
  }
}

const refusalOf = (args: {
  facts: RepositoryFacts
  write: ProjectFileWrite
}): ProjectFileOutcome | null => {
  const { facts, write } = args
  if (!facts.inWorkTree) return { path: write.path, state: EProjectFileState.SkippedNoRepository }
  if (facts.tracked === null) {
    return {
      path: write.path,
      state: EProjectFileState.Failed,
      reason: 'git could not check whether the path is tracked',
    }
  }
  if (isTracked({ tracked: facts.tracked, path: write.relativePath })) {
    return { path: write.path, state: EProjectFileState.SkippedTracked }
  }
  if (facts.ignored === null) {
    return {
      path: write.path,
      state: EProjectFileState.Failed,
      reason: 'git could not check whether the path is ignored',
    }
  }
  return null
}

const writeInRepository = async (args: {
  files: FileSystemPort
  processes: ProcessPort
  root: string
  writes: readonly ProjectFileWrite[]
  signal?: AbortSignal | undefined
}): Promise<ProjectFileOutcome[]> => {
  const { files, writes } = args
  const facts = await repositoryFactsOf({
    processes: args.processes,
    root: args.root,
    relativePaths: writes.map((write) => write.relativePath),
    signal: args.signal,
  })
  const planned = writes.map((write) => ({ write, refusal: refusalOf({ facts, write }) }))
  const toExclude = planned.flatMap(({ write, refusal }) =>
    refusal === null && facts.ignored?.has(write.relativePath) === false ? [write] : [],
  )
  const failure = planned.every(({ refusal }) => refusal !== null)
    ? undefined
    : await excludeLocally({
        files,
        excludeFile: facts.excludeFile,
        relativePaths: toExclude.map((write) => write.relativePath),
      }).then(
        (): string | undefined => undefined,
        (error: unknown) => messageOf(error),
      )
  if (failure !== undefined) {
    return planned.map(
      ({ write, refusal }) =>
        refusal ?? { path: write.path, state: EProjectFileState.Failed, reason: failure },
    )
  }
  const written = await Promise.all(
    planned.map(({ write, refusal }) => refusal ?? writeOne({ files, write })),
  )
  const excludedPaths = new Set(toExclude.map((write) => write.path))
  return written.map((outcome) =>
    excludedPaths.has(outcome.path) && outcome.state === EProjectFileState.Written
      ? { path: outcome.path, state: EProjectFileState.WrittenLocallyExcluded }
      : outcome,
  )
}

const byRoot = (writes: readonly ProjectFileWrite[]): Map<string, ProjectFileWrite[]> => {
  const groups = new Map<string, ProjectFileWrite[]>()
  for (const write of writes) groups.set(write.root, [...(groups.get(write.root) ?? []), write])
  return groups
}

export const writeProjectFiles = async (args: {
  mounts: readonly ScopedFileMount[]
  files: FileSystemPort
  processes: ProcessPort
  roots: ProjectFileRoots
  signal?: AbortSignal | undefined
}): Promise<readonly ProjectFileOutcome[]> => {
  if (args.mounts.length === 0) return []
  const plan = projectFilePlanOf({ mounts: args.mounts, roots: args.roots })
  const outcomeOf = new Map<ProjectFileWrite, ProjectFileOutcome>()
  const repositoryGroups = [...byRoot(plan.writes.filter((write) => write.repository))]
  const homeWrites = Promise.all(
    plan.writes
      .filter((write) => !write.repository)
      .map(async (write) => outcomeOf.set(write, await writeOne({ files: args.files, write }))),
  )
  for (const [root, writes] of repositoryGroups) {
    const outcomes = await writeInRepository({ ...args, root, writes })
    writes.forEach((write, index) => {
      const outcome = outcomes[index]
      if (outcome !== undefined) outcomeOf.set(write, outcome)
    })
  }
  await homeWrites
  return [
    ...plan.outcomes,
    ...plan.writes.flatMap((write) => {
      const outcome = outcomeOf.get(write)
      return outcome === undefined ? [] : [outcome]
    }),
  ]
}
