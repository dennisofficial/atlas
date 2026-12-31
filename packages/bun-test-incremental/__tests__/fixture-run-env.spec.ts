import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { Fixture } from './fixture-support'

setDefaultTimeout(60_000)

const SPREAD_SPEC =
  "import { expect, test } from 'bun:test'\ntest('spread', () => { expect(Object.keys({ ...process.env }).length).toBeGreaterThan(0) })\n"

describe('incremental pass cache env inputs', () => {
  test('an env var a later preload sets per run does not invalidate a cached pass', () => {
    const fixture = new Fixture({
      'setup.ts': 'process.env.FX_RUN_DB = `db_${process.pid}`\n',
      '__tests__/db.spec.ts':
        "import { expect, test } from 'bun:test'\ntest('db', () => { expect(process.env.FX_RUN_DB).toStartWith('db_') })\n",
    })
    const preload = ['--preload', './setup.ts']
    expect(fixture.run('1', preload).recorded).toBe(1)
    expect(fixture.run('1', preload).executed).toEqual([])
  })

  test('the runner image version is not an input of a spec that enumerates env', () => {
    const fixture = new Fixture({ '__tests__/spread.spec.ts': SPREAD_SPEC })
    fixture.run('1', [], { ImageVersion: '20261116.202' })
    expect(fixture.run('1', [], { ImageVersion: '20261122.9' }).executed).toEqual([])
  })

  test('the Go and Gradle paths of a runner image are not inputs of a spec that enumerates env', () => {
    const fixture = new Fixture({ '__tests__/spread.spec.ts': SPREAD_SPEC })
    fixture.run('1', [], {
      GOROOT_1_27_X64: '/opt/hostedtoolcache/go/1.27.3/x64',
      GRADLE_HOME: '/usr/share/gradle-9.2.0',
    })
    const nextImage = {
      GOROOT_1_27_X64: '/opt/hostedtoolcache/go/1.27.4/x64',
      GOROOT_1_28_X64: '/opt/hostedtoolcache/go/1.28.0/x64',
      GRADLE_HOME: '/usr/share/gradle-9.3.0',
    }
    expect(fixture.run('1', [], nextImage).executed).toEqual([])
  })

  test('the port Docker binds a test service to is not an input, but the database is', () => {
    const fixture = new Fixture({ '__tests__/spread.spec.ts': SPREAD_SPEC })
    const services = (params: { ports: [number, number]; database: string }) => ({
      ATLAS_TEST_DATABASE_URL: `postgresql://u:p@127.0.0.1:${params.ports[0]}/${params.database}`,
      ATLAS_TEST_REDIS_URL: `redis://127.0.0.1:${params.ports[1]}`,
    })
    fixture.run('1', [], services({ ports: [32768, 32769], database: 'one' }))
    const moved = services({ ports: [32769, 32770], database: 'one' })
    expect(fixture.run('1', [], moved).executed).toEqual([])
    const plan = fixture.run('plan', [], services({ ports: [32769, 32770], database: 'two' }))
    expect(plan.output).toContain('changed: env (value changed: ATLAS_TEST_DATABASE_URL)')
  })

  test('an env rerun names the variable that appeared since the pass', () => {
    const fixture = new Fixture({ '__tests__/spread.spec.ts': SPREAD_SPEC })
    fixture.run('1')
    const plan = fixture.run('plan', [], { FX_RUNNER_ONLY: '1' })
    expect(plan.output).toContain('changed: env (now set: FX_RUNNER_ONLY)')
  })

  test('an env rerun names the read variable whose value changed, not the value', () => {
    const fixture = new Fixture({
      '__tests__/read.spec.ts':
        "import { expect, test } from 'bun:test'\ntest('read', () => { expect(process.env.FX_MODE).toBeDefined() })\n",
    })
    fixture.run('1', [], { FX_MODE: 'first-mode' })
    const plan = fixture.run('plan', [], { FX_MODE: 'second-mode' })
    expect(plan.output).toContain('changed: env (value changed: FX_MODE)')
    expect(plan.output).not.toContain('second-mode')
  })

  test('an env var a spec sets after reading it does not invalidate its own cached pass', () => {
    const fixture = new Fixture({
      '__tests__/mutate.spec.ts':
        "import { expect, test } from 'bun:test'\ntest('mutate', () => {\n  expect(typeof (process.env.FX_COUNTER ?? '')).toBe('string')\n  process.env.FX_COUNTER = String(Math.random())\n})\n",
    })
    expect(fixture.run('1').recorded).toBe(1)
    const warm = fixture.run('1')
    expect(warm.executed).toEqual([])
    expect(warm.reused).toBe(1)
  })
})
