import { describe, expect, it } from 'bun:test'

import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  WORKLOAD_NICE,
  WORKLOAD_OOM_SCORE_ADJ,
  demotedCommand,
  preludeScript,
  workloadPolicy,
} from '../workload-priority'

const NONCE = 'a1b2c3d4e5f6'
const POD_ENV = { ATLAS_API_PROVISIONED: '1' }
const NICE_ONLY = { nice: WORKLOAD_NICE, oomScoreAdj: null, cgroup: null }
const BOTH = { nice: WORKLOAD_NICE, oomScoreAdj: WORKLOAD_OOM_SCORE_ADJ, cgroup: null }
const WORK = '/sys/fs/cgroup/atlas-work'
const BOXED = { ...BOTH, cgroup: WORK }

describe('workloadPolicy', () => {
  it('raises the oom score only on linux inside an api-provisioned pod', () => {
    expect(workloadPolicy({ env: POD_ENV, platform: 'linux' })).toEqual(BOTH)
  })

  it('leaves the oom score alone outside a pod', () => {
    expect(workloadPolicy({ env: {}, platform: 'linux' })).toEqual(NICE_ONLY)
  })

  it('leaves the oom score alone in a local docker pod', () => {
    const env = { ...POD_ENV, ATLAS_POD_NAME: 'pod-1' }
    expect(workloadPolicy({ env, platform: 'linux' })).toEqual(NICE_ONLY)
  })

  it('leaves the oom score alone off linux', () => {
    expect(workloadPolicy({ env: POD_ENV, platform: 'darwin' })).toEqual(NICE_ONLY)
  })

  it('does nothing on windows', () => {
    expect(workloadPolicy({ env: POD_ENV, platform: 'win32' })).toEqual({
      nice: null,
      oomScoreAdj: null,
      cgroup: null,
    })
  })

  it('learns the cgroup split from the env on linux only', () => {
    const env = { ...POD_ENV, ATLAS_WORKLOAD_CGROUP: WORK }
    expect(workloadPolicy({ env, platform: 'linux' }).cgroup).toBe(WORK)
    expect(workloadPolicy({ env, platform: 'darwin' }).cgroup).toBeNull()
    expect(workloadPolicy({ env: POD_ENV, platform: 'linux' }).cgroup).toBeNull()
  })
})

describe('preludeScript', () => {
  it('is null when nothing is to be applied', () => {
    expect(
      preludeScript({ policy: { nice: null, oomScoreAdj: null, cgroup: null }, boxNonce: NONCE }),
    ).toBeNull()
  })

  it('writes the oom score before the nice step and always ends in an exec of the command', () => {
    const script = preludeScript({ policy: BOTH, boxNonce: NONCE }) ?? ''
    expect(script.indexOf('/proc/self/oom_score_adj')).toBeLessThan(script.indexOf('nice -n'))
    expect(script).toContain('echo 800 > /proc/self/oom_score_adj')
    expect(script.trimEnd().endsWith('exec "$@"')).toBe(true)
  })

  it('omits the oom write when the policy has none', () => {
    expect(preludeScript({ policy: NICE_ONLY, boxNonce: NONCE })).not.toContain('oom_score_adj')
  })

  it('refuses a non-integer value rather than interpolating it into shell', () => {
    expect(
      preludeScript({
        policy: { nice: 0, oomScoreAdj: Number.NaN, cgroup: null },
        boxNonce: NONCE,
      }),
    ).toBeNull()
    expect(
      preludeScript({ policy: { nice: 1.5, oomScoreAdj: null, cgroup: null }, boxNonce: NONCE }),
    ).toBeNull()
  })
})

describe('preludeScript with a cgroup', () => {
  it('joins its own box first, before the oom and nice steps', () => {
    const script = preludeScript({ policy: BOXED, boxNonce: NONCE }) ?? ''
    expect(
      script.startsWith(
        `{ b=${WORK}/w-$$-${NONCE}; mkdir "$b" && { echo 1 > "$b/memory.oom.group"; echo $$ > "$b/cgroup.procs"; }; } 2>/dev/null`,
      ),
    ).toBe(true)
    expect(script.indexOf('cgroup.procs')).toBeLessThan(script.indexOf('oom_score_adj'))
    expect(script.indexOf('cgroup.procs')).toBeLessThan(script.indexOf('nice -n'))
    expect(script.trimEnd().endsWith('exec "$@"')).toBe(true)
  })

  it('works when it is the only step', () => {
    const script = preludeScript({
      policy: { nice: null, oomScoreAdj: null, cgroup: WORK },
      boxNonce: NONCE,
    })
    expect(script).toContain('cgroup.procs')
  })

  it('refuses a path that could carry shell syntax', () => {
    for (const cgroup of ['/a b', '/a;rm -rf /', 'relative/path', '/a$(x)', "/a'b", '']) {
      expect(preludeScript({ policy: { ...BOTH, cgroup }, boxNonce: NONCE })).toBeNull()
    }
  })

  it('refuses a box nonce that could carry shell syntax or be empty', () => {
    for (const boxNonce of ['', 'a b', 'a;b', '$(x)', '../x', 'ABC']) {
      expect(preludeScript({ policy: BOXED, boxNonce })).toBeNull()
    }
  })

  it('joins the box only when it created it', () => {
    const script = preludeScript({ policy: BOXED, boxNonce: NONCE }) ?? ''
    expect(script).toContain('mkdir "$b" && {')
    expect(script).not.toContain('rmdir')
  })

  it('is unchanged when the cgroup is null', () => {
    expect(preludeScript({ policy: BOTH, boxNonce: NONCE })).not.toContain('cgroup')
  })
})

describe('demotedCommand', () => {
  it('passes the original argv through as positional parameters', () => {
    const cmd = ['bash', '-c', "echo 'a b'; exit 3"]
    const wrapped = demotedCommand({ cmd, policy: BOTH, boxNonce: NONCE })
    expect(wrapped.slice(0, 2)).toEqual(['/bin/sh', '-c'])
    expect(wrapped.slice(3)).toEqual(['sh', ...cmd])
  })

  it('leaves the command unwrapped when the policy is empty', () => {
    const cmd = ['bash', '-c', 'true']
    expect(
      demotedCommand({
        cmd,
        policy: { nice: null, oomScoreAdj: null, cgroup: null },
        boxNonce: NONCE,
      }),
    ).toEqual(cmd)
  })

  it('leaves an unresolvable executable unwrapped so the spawn error is unchanged', () => {
    const cmd = ['definitely-not-a-real-binary-xyz', '--flag']
    expect(demotedCommand({ cmd, policy: BOTH, boxNonce: NONCE })).toEqual(cmd)
  })

  it('leaves an empty command alone', () => {
    expect(demotedCommand({ cmd: [], policy: BOTH, boxNonce: NONCE })).toEqual([])
  })
})

describe('the prelude run by a real shell', () => {
  const runIn = async (args: { workGroup: string; nonce: string }): Promise<number> => {
    const policy = { nice: null, oomScoreAdj: null, cgroup: args.workGroup }
    const script = preludeScript({ policy, boxNonce: args.nonce }) ?? ''
    const child = Bun.spawn({ cmd: ['/bin/sh', '-c', script, 'sh', 'true'], stdout: 'ignore' })
    await child.exited
    return child.pid
  }

  it('creates a box named for its pid and nonce and joins it', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prelude-box-'))
    try {
      const pid = await runIn({ workGroup: root, nonce: NONCE })
      expect(readdirSync(root)).toEqual([`w-${pid}-${NONCE}`])
      expect(readFileSync(join(root, `w-${pid}-${NONCE}`, 'cgroup.procs'), 'utf8').trim()).toBe(
        String(pid),
      )
      expect(readFileSync(join(root, `w-${pid}-${NONCE}`, 'memory.oom.group'), 'utf8').trim()).toBe(
        '1',
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('does not touch a stale box with another name', async () => {
    const root = mkdtempSync(join(tmpdir(), 'prelude-box-'))
    try {
      const stale = join(root, 'w-1-deadbeef')
      mkdirSync(stale)
      writeFileSync(join(stale, 'cgroup.procs'), '4242\n')
      await runIn({ workGroup: root, nonce: NONCE })
      expect(readFileSync(join(stale, 'cgroup.procs'), 'utf8')).toBe('4242\n')
      expect(readdirSync(root)).toHaveLength(2)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('leaves the command unboxed when the box cannot be created', async () => {
    const missing = join(tmpdir(), 'prelude-box-missing-parent', 'atlas-work')
    const child = Bun.spawn({
      cmd: [
        '/bin/sh',
        '-c',
        preludeScript({
          policy: { nice: null, oomScoreAdj: null, cgroup: missing },
          boxNonce: NONCE,
        }) ?? '',
        'sh',
        'true',
      ],
      stdout: 'ignore',
    })
    expect(await child.exited).toBe(0)
  })
})
