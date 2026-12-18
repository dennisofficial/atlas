import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { imageMediaType } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { builtInSkillEntry } from '../catalogue'
import { ESkillFileKind } from '../core'
import type { BuiltInFile } from './builtin-files'
import { builtInSkillsRoot } from './builtin-skills-root'
import { bytesOf } from './daemon'
import type { CloudSkillSource } from './port'
import { cloudEntryOf, isBuiltInSkill, isCloudSkill, isRepoSkill } from './skill-body'
import type { CatalogueSkill } from './types'

export type LoadedSkillFile =
  | { kind: ESkillFileKind.Text; text: string; revision: number; hash: string }
  | { kind: ESkillFileKind.Binary; bytes: Uint8Array; revision: number; hash: string }

export type SkillFileRead = { ok: true; file: LoadedSkillFile } | { ok: false; reason: string }

const NUL_BYTE = 0

const utf8Decoder = new TextDecoder()

const isBinaryFile = (file: BuiltInFile): file is { path: string; binary: string } =>
  'binary' in file

const directoryOfBuiltIn = (name: string): string => builtInSkillEntry(name)?.name ?? name

const textFileOf = (text: string): SkillFileRead => ({
  ok: true,
  file: { kind: ESkillFileKind.Text, text, revision: 0, hash: '' },
})

const builtInFileOf = async (args: {
  skill: CatalogueSkill
  path: string
}): Promise<SkillFileRead | null> => {
  if (!isBuiltInSkill(args.skill)) return null
  const wanted = args.path.toLowerCase()
  const found = args.skill.files.find((file) => file.path.toLowerCase() === wanted)
  if (found === undefined || !isBinaryFile(found)) return null

  const bytes = await readFile(
    join(builtInSkillsRoot(), directoryOfBuiltIn(args.skill.name), found.path),
  ).catch(() => null)
  if (bytes === null)
    return {
      ok: false,
      reason: `the ${args.skill.name} skill bundles "${found.path}", but its bytes could not be read in this session`,
    }
  return {
    ok: true,
    file: { kind: ESkillFileKind.Binary, bytes: new Uint8Array(bytes), revision: 0, hash: '' },
  }
}

const bundledFileOf = async (args: {
  ctx: PluginPodContext
  cloud: CloudSkillSource
  skill: CatalogueSkill
  path: string
}): Promise<SkillFileRead | null> => {
  if (isCloudSkill(args.skill)) {
    const found = await args.cloud.file(cloudEntryOf(args.skill), args.path)
    if (found === null) return null
    return found.isText
      ? {
          ok: true,
          file: {
            kind: ESkillFileKind.Text,
            text: utf8Decoder.decode(found.bytes),
            revision: found.revision,
            hash: found.hash,
          },
        }
      : {
          ok: true,
          file: {
            kind: ESkillFileKind.Binary,
            bytes: found.bytes,
            revision: found.revision,
            hash: found.hash,
          },
        }
  }
  if (isBuiltInSkill(args.skill)) {
    const found = args.skill.files.find(
      (file) => !isBinaryFile(file) && file.path.toLowerCase() === args.path.toLowerCase(),
    )
    return found === undefined || isBinaryFile(found) ? null : textFileOf(found.text)
  }
  return null
}

const repoFileOf = async (args: {
  ctx: PluginPodContext
  skill: CatalogueSkill
  path: string
}): Promise<SkillFileRead | null> => {
  if (!isRepoSkill(args.skill)) return null
  const read = await bytesOf({ ctx: args.ctx, path: join(args.skill.directory, args.path) })
  if (!read.ok) return null

  const mediaType = imageMediaType(read.value)
  if (mediaType !== null || read.value.includes(NUL_BYTE))
    return {
      ok: true,
      file: { kind: ESkillFileKind.Binary, bytes: read.value, revision: 0, hash: '' },
    }
  return textFileOf(utf8Decoder.decode(read.value))
}

export const skillFileOf = async (args: {
  ctx: PluginPodContext
  cloud: CloudSkillSource
  skill: CatalogueSkill
  path: string
}): Promise<SkillFileRead> => {
  const binary = await builtInFileOf({ skill: args.skill, path: args.path })
  if (binary !== null) return binary

  const bundled = await bundledFileOf(args)
  if (bundled !== null) return bundled

  const repo = await repoFileOf({ ctx: args.ctx, skill: args.skill, path: args.path })
  if (repo !== null) return repo

  return {
    ok: false,
    reason: `the ${args.skill.name} skill bundles no readable file at "${args.path}"`,
  }
}
