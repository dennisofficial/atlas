'use client'

import { useCallback } from 'react'
import { skillUsageKeyOf, withSkillUsage } from '@dltech/atlas-client/settings'
import { useSkillUsage } from './use-skill-usage'
import type { ESkillUsagePeriod, SkillFileMeta, SkillSummary } from '@dltech/atlas-wire/web'

import {
  newSkillFileOf,
  skillPathContains,
  skillRenamePlan,
  skillFileWriteOf,
} from '@dltech/atlas-client/settings'

import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'

import {
  fileToBase64,
  fromBase64Utf8,
  getSkillFile,
  listSkillFiles,
  listSkills,
  putSkillFile,
  removeSkill,
  removeSkillFile,
  sha256HexOfBase64,
  sha256HexOfText,
  toBase64Utf8,
  type SkillScopeTarget,
} from './skills-api'

export type { SkillScopeTarget }

export const keyOfSkills = (target: SkillScopeTarget): string => {
  if (target.groupId !== undefined) return `skills:group:${target.groupId}`
  if (target.projectId !== undefined) return `skills:project:${target.projectId}`
  return 'skills:personal'
}

const putBase64 = async (
  target: SkillScopeTarget & { skill: string; path: string; baseRevision?: number },
  content: string,
): Promise<number> =>
  putSkillFile(
    await skillFileWriteOf({
      target,
      content,
      baseRevision: target.baseRevision,
      hashOf: sha256HexOfBase64,
    }),
  )

export type SkillsSnapshot = { skills: SkillSummary[]; fetchedAt: number }

export function useSkills({
  target,
  period,
}: {
  target: SkillScopeTarget
  period: ESkillUsagePeriod
}) {
  const load = useCallback(
    async (): Promise<SkillsSnapshot> => ({
      skills: await listSkills(target),
      fetchedAt: Date.now(),
    }),
    [target.scope, target.projectId, target.groupId],
  )
  const query = useCloudQuery<SkillsSnapshot>({ key: keyOfSkills(target), load })
  const usage = useSkillUsage({
    targets: query.state === EQueryState.Ready ? [target] : [],
    period,
  })
  const { reload } = query

  const createSkill = useCallback(
    async (name: string) => {
      await putSkillFile(await newSkillFileOf({ target, name, hashOf: sha256HexOfText }))
      reload()
    },
    [reload, target.scope, target.projectId, target.groupId],
  )

  const deleteSkills = useCallback(
    async (names: string[]) => {
      for (const name of names) await removeSkill({ ...target, skill: name })
      reload()
    },
    [reload, target.scope, target.projectId, target.groupId],
  )

  const enriched =
    query.state !== EQueryState.Ready
      ? query
      : {
          ...query,
          data: {
            ...query.data,
            skills: withSkillUsage({
              skills: query.data.skills,
              usage: usage.get(skillUsageKeyOf(target))?.usage,
            }),
          },
        }
  return { query: enriched, createSkill, deleteSkills }
}

export function useSkillFiles(target: SkillScopeTarget & { skill: string }) {
  const load = useCallback(
    () => listSkillFiles(target),
    [target.scope, target.projectId, target.groupId, target.skill],
  )
  const query = useCloudQuery<SkillFileMeta[]>({
    key: `${keyOfSkills(target)}:${target.skill}`,
    load,
  })
  const { reload } = query

  const readTextFile = useCallback(
    async (path: string): Promise<{ content: string; revision: number }> => {
      const file = await getSkillFile({ ...target, path })
      return { content: fromBase64Utf8(file.content), revision: file.revision }
    },
    [target.scope, target.projectId, target.groupId, target.skill],
  )

  const deletePath = useCallback(
    async (path: string) => {
      const files = await listSkillFiles(target)
      const doomed = files.filter((file) => skillPathContains({ parent: path, path: file.path }))
      for (const file of doomed) {
        await removeSkillFile({ ...target, path: file.path, baseRevision: file.revision })
      }
      reload()
    },
    [reload, target.scope, target.projectId, target.groupId, target.skill],
  )

  const addTextFile = useCallback(
    async (path: string) => {
      await putBase64({ ...target, path }, toBase64Utf8(''))
      reload()
    },
    [reload, target.scope, target.projectId, target.groupId, target.skill],
  )

  const uploadFile = useCallback(
    async (path: string, file: File) => {
      await putBase64({ ...target, path }, await fileToBase64(file))
      reload()
    },
    [reload, target.scope, target.projectId, target.groupId, target.skill],
  )

  const renamePath = useCallback(
    async ({ from, to }: { from: string; to: string }) => {
      const files = await listSkillFiles(target)
      const moving = skillRenamePlan({ files, from, to })
      for (const { file, path: nextPath } of moving) {
        const current = await getSkillFile({ ...target, path: file.path })
        await putSkillFile({
          ...target,
          path: nextPath,
          content: current.content,
          contentHash: current.contentHash,
        })
        await removeSkillFile({ ...target, path: file.path, baseRevision: file.revision })
      }
      reload()
    },
    [reload, target.scope, target.projectId, target.groupId, target.skill],
  )

  return { query, readTextFile, deletePath, addTextFile, uploadFile, renamePath }
}
