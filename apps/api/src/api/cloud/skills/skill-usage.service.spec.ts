import { useTestDatabase } from '@dltech/atlas-db/testing'
import { ESkillScope, ESkillUsagePeriod, type SkillUsage } from '@dltech/atlas-wire'
import { beforeEach, describe, expect, it } from 'bun:test'
import {
  DAY_MS,
  legacyUsageSql,
  MONTHLY_AGE_DAYS,
  NOW,
  seedUsageFixture,
  USER,
} from './skill-usage.fixture'
import { SkillUsageService, usageStatement } from './skill-usage.service'

type UsageRow = { key: string | null; usedCount: number; lastUsedAt: Date | null }

const scopes = [
  { scope: ESkillScope.Personal, multiplier: 4 },
  { scope: ESkillScope.Project, projectId: 'project-a', multiplier: 1 },
  { scope: ESkillScope.Group, groupId: 'group-a', multiplier: 2 },
] as const

const periods = [
  { period: ESkillUsagePeriod.Week, days: 7, extraSkills: [] },
  { period: ESkillUsagePeriod.Month, days: 30, extraSkills: ['monthly'] },
  { period: ESkillUsagePeriod.All, days: null, extraSkills: ['monthly', 'expired'] },
] as const

const SKILL_NAMES = ['review', 'escaped', 'monthly', 'expired']

const lastUsedOf = (skill: string): string => {
  if (skill === 'review') return NOW.toISOString()
  if (skill === 'escaped') return new Date(NOW.getTime() - 8 * 60_000).toISOString()
  if (skill === 'monthly') return new Date(NOW.getTime() - MONTHLY_AGE_DAYS * DAY_MS).toISOString()
  return new Date(NOW.getTime() - 31 * DAY_MS).toISOString()
}

const expectedUsageOf = ({
  skills,
  multiplier,
}: {
  skills: readonly string[]
  multiplier: number
}) =>
  new Map<string, SkillUsage>(
    skills.map((skill) => [
      skill,
      {
        usedCount: (skill === 'review' || skill === 'escaped' ? 2 : 1) * multiplier,
        lastUsedAt: lastUsedOf(skill),
      },
    ]),
  )

const normalize = (rows: UsageRow[]) =>
  new Map<string, SkillUsage>(
    rows.flatMap((row) =>
      row.key === null
        ? []
        : [
            [
              row.key,
              { usedCount: row.usedCount, lastUsedAt: row.lastUsedAt?.toISOString() ?? null },
            ],
          ],
    ),
  )

describe('SkillUsageService candidate scan', () => {
  const testDb = useTestDatabase()
  const usage = new SkillUsageService()
  beforeEach(seedUsageFixture)

  for (const { period, days, extraSkills } of periods) {
    for (const scope of scopes) {
      it(`preserves legacy counts and timestamps for ${scope.scope} scope over ${period}`, async () => {
        const { pool } = testDb()
        const projectId = 'projectId' in scope ? scope.projectId : undefined
        const groupId = 'groupId' in scope ? scope.groupId : undefined
        const baseline = await pool.query<UsageRow>(legacyUsageSql, [
          USER,
          projectId,
          groupId,
          days,
        ])
        const actual = await usage.usageFor({
          userId: USER,
          ...scope,
          period,
          skillNames: SKILL_NAMES,
        })
        expect(actual).toEqual(normalize(baseline.rows))
        expect(actual).toEqual(
          expectedUsageOf({
            skills: ['review', 'escaped', ...extraSkills],
            multiplier: scope.multiplier,
          }),
        )
      })
    }
  }

  it('counts the last 30 days when no period is given', async () => {
    const actual = await usage.usageFor({
      userId: USER,
      scope: ESkillScope.Project,
      projectId: 'project-a',
      skillNames: SKILL_NAMES,
    })
    expect([...actual.keys()].sort()).toEqual(['escaped', 'monthly', 'review'])
  })

  it('does not scan when no skills are requested', async () => {
    expect(
      await usage.usageFor({ userId: USER, scope: ESkillScope.Personal, skillNames: [] }),
    ).toEqual(new Map())
  })

  it('uses the partial candidate index for every scope and period', async () => {
    const { pool } = testDb()
    await pool.query(`INSERT INTO "Event" ("threadId", seq, id, epoch, type, "runId", at, "prevHash", hash, canonical)
      SELECT 'thread-a', n, 'noise-' || n, 1, 'tool-called', 'run', now(), 'h', 'h',
        '{"name":"bash","input":{"command":"' || repeat(md5(n::text), 100) || '"}}'
      FROM generate_series(101, 10100) n`)
    await pool.query('ANALYZE "Event"')
    const indexes = await pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'Event' AND indexname LIKE 'Event_skill_usage%'`,
    )
    const indexName = indexes.rows[0]?.indexname
    expect(indexName).toBeDefined()
    for (const { period, scope } of periods.flatMap(({ period }) =>
      scopes.map((scope) => ({ period, scope })),
    )) {
      const args = {
        userId: USER,
        period,
        ...('projectId' in scope ? { projectId: scope.projectId } : {}),
        ...('groupId' in scope ? { groupId: scope.groupId } : {}),
      }
      const plan = testDb().db.toSql(usageStatement(args).returnsRow({}).build())
      const baseline = await pool.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN (ANALYZE, BUFFERS) ${legacyUsageSql}`,
        [
          USER,
          'projectId' in scope ? scope.projectId : null,
          'groupId' in scope ? scope.groupId : null,
          30,
        ],
      )
      const result = await pool.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN (ANALYZE, BUFFERS) ${plan.sql}`,
        [...plan.params],
      )
      const text = result.rows.map((row) => row['QUERY PLAN']).join('\n')
      expect(baseline.rows.map((row) => row['QUERY PLAN']).join('\n')).not.toContain(
        indexName ?? 'missing-index',
      )
      expect(text).toContain(indexName ?? 'missing-index')
    }
  }, 30_000)
})
