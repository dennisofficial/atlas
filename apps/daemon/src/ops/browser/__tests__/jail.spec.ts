import { afterAll, beforeAll, describe, expect, it, spyOn } from 'bun:test'
import { existsSync } from 'node:fs'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BROWSER_ACCOUNT, layoutOf, prepareLayout } from '../account'
import { confined } from '../jail'

const root = process.platform === 'linux' && process.getuid?.() === 0
const able = root && Bun.which('unshare') !== null && Bun.which('setpriv') !== null

describe('confined', () => {
  it('refuses a daemon that is not root, and says so', () => {
    const getuid = spyOn(process, 'getuid').mockReturnValue(1000)

    expect(() => confined({ cmd: ['true'], dir: '/x', account: BROWSER_ACCOUNT })).toThrow(
      /needs a root daemon/,
    )
    getuid.mockRestore()
  })
})

describe.skipIf(!able)('the confinement of the pod browser', () => {
  let dir = ''
  let outside = ''

  const inside = async (script: string, at = dir) => {
    const child = Bun.spawn({
      cmd: confined({ cmd: ['/bin/sh', '-c', script], dir: at, account: BROWSER_ACCOUNT }),
      env: { PATH: '/usr/sbin:/usr/bin:/sbin:/bin' },
      stdout: 'pipe',
      stderr: 'pipe',
    })
    const [out, errors] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ])
    return { code: await child.exited, out: out.trim(), errors }
  }

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'atlas-browser-jail-'))
    outside = await mkdtemp(join(tmpdir(), 'atlas-browser-outside-'))
    await chmod(outside, 0o755)
    await writeFile(join(outside, 'open'), 'readable by anyone', { mode: 0o644 })
    await prepareLayout({ layout: layoutOf(dir), account: BROWSER_ACCOUNT })
    await writeFile(join(dir, 'root-only'), 'secret', { mode: 0o600 })
    await writeFile(join(layoutOf(dir).files, 'upload.txt'), 'to upload', { mode: 0o640 })
  })

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  })

  it('runs as the browser user, with no group, capability or way to gain one', async () => {
    const identity = await inside('id -u; id -g; id -G')
    expect(identity.out.split('\n')).toEqual(['48123', '48123', '48123'])

    const status = await inside('grep -E "^(NoNewPrivs|CapEff|CapInh|CapAmb):" /proc/self/status')
    expect(status.out).toContain('NoNewPrivs:\t1')
    expect(status.out.match(/Cap\w+:\t0{16}/gu)).toHaveLength(3)
  })

  it('cannot use sudo', async () => {
    expect((await inside('sudo -n id')).code).not.toBe(0)
  })

  it('cannot read root files or the environment of the first process', async () => {
    expect((await inside(`cat '${dir}/root-only'`)).code).not.toBe(0)
    expect((await inside('cat /proc/1/environ')).code).not.toBe(0)
    expect((await inside('test -e /proc/1')).code).not.toBe(0)
  })

  it('sees neither the workspace volume nor the temporary files of the pod', async () => {
    expect((await inside(`cat '${outside}/open'`)).code).not.toBe(0)
    expect((await inside('ls /atlas 2>/dev/null')).out).toBe('')
  })

  it('cannot write the tools of the pod, and has temporary folders of its own', async () => {
    for (const path of ['/opt', '/usr/local/bin', '/etc']) {
      expect((await inside(`touch ${path}/atlas-jail-probe`)).code).not.toBe(0)
      expect(existsSync(`${path}/atlas-jail-probe`)).toBe(false)
    }
    for (const path of ['/tmp', '/var/tmp', '/dev/shm']) {
      expect((await inside(`touch ${path}/atlas-jail-probe`)).code).toBe(0)
      expect(existsSync(`${path}/atlas-jail-probe`)).toBe(false)
    }
  })

  it('exchanges files with root through the files folder, without removing root files', async () => {
    const { files } = layoutOf(dir)

    expect((await inside(`cat '${files}/upload.txt'`)).out).toBe('to upload')
    expect((await inside(`rm -f '${files}/upload.txt'`)).code).not.toBe(0)
    expect((await inside(`echo downloaded > '${files}/download.txt'`)).code).toBe(0)
    expect(await readFile(join(files, 'download.txt'), 'utf8')).toBe('downloaded\n')
    expect((await inside(`touch '${dir}/chrome-made'`)).code).not.toBe(0)
  })

  it('says it cannot confine the browser instead of running it unconfined', async () => {
    const failed = await inside('echo ran', join(dir, 'absent'))

    expect(failed.code).not.toBe(0)
    expect(failed.out).toBe('')
    expect(failed.errors).toContain('cannot confine the pod browser')
  })
})
