import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'

const workflow = Bun.YAML.parse(
  await Bun.file(join(import.meta.dirname, '../../.github/workflows/ci.yml')).text(),
)

const readAt = (args: { root: unknown; path: string[] }): unknown => {
  let value = args.root
  for (const key of args.path) {
    if (typeof value !== 'object' || value === null) return undefined
    value = Reflect.get(value, key)
  }
  return value
}

const testJob = readAt({ root: workflow, path: ['jobs', 'test'] })

describe('isolated CI test services', () => {
  it('lets Docker allocate host ports instead of competing for a fixed runner port', () => {
    expect(readAt({ root: testJob, path: ['services', 'postgres', 'ports'] })).toEqual(['5432/tcp'])
    expect(readAt({ root: testJob, path: ['services', 'redis', 'ports'] })).toEqual(['6379/tcp'])
    expect(readAt({ root: testJob, path: ['env', 'ATLAS_TEST_DATABASE_URL'] })).toBeUndefined()
    expect(readAt({ root: testJob, path: ['env', 'ATLAS_TEST_REDIS_URL'] })).toBeUndefined()
  })

  it('passes the assigned service ports to all test processes', () => {
    const raw = readAt({ root: testJob, path: ['steps'] })
    if (!Array.isArray(raw)) throw new Error('test job steps are missing')
    const steps: unknown[] = raw
    const step = steps.find(
      (entry) => readAt({ root: entry, path: ['name'] }) === 'bind isolated test services',
    )
    expect(readAt({ root: step, path: ['env', 'POSTGRES_PORT'] })).toBe(
      '${{ job.services.postgres.ports[5432] }}',
    )
    expect(readAt({ root: step, path: ['env', 'REDIS_PORT'] })).toBe(
      '${{ job.services.redis.ports[6379] }}',
    )
    expect(readAt({ root: step, path: ['run'] })).toContain('ATLAS_TEST_DATABASE_URL=')
    expect(readAt({ root: step, path: ['run'] })).toContain('ATLAS_TEST_REDIS_URL=')
    expect(readAt({ root: step, path: ['run'] })).toContain('GITHUB_ENV')
  })
})
