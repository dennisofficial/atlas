import { spawned, type Ran } from './publish-rig'

export type FakeGithubFaults = {
  unverified?: boolean
  failNextRefUpdate?: string | undefined
  beforeRefUpdate?: (() => Promise<void>) | undefined
}

const BOT_ENV = {
  GIT_AUTHOR_NAME: 'atlas-by-dl[bot]',
  GIT_AUTHOR_EMAIL: 'bot@users.noreply.github.com',
  GIT_COMMITTER_NAME: 'GitHub',
  GIT_COMMITTER_EMAIL: 'noreply@github.com',
}

const NO_SUCH_REF = '0'.repeat(40)

const requestOf = (argv: readonly string[]) => {
  let method = 'GET'
  let path = ''
  const fields: [string, string][] = []
  for (let index = 0; index < argv.length; index += 1) {
    const word = argv[index] ?? ''
    if (word === '-X') {
      method = argv[(index += 1)] ?? method
      continue
    }
    if (word === '--jq') {
      index += 1
      continue
    }
    if (word === '-f' || word === '-F') {
      const field = argv[(index += 1)] ?? ''
      const equals = field.indexOf('=')
      fields.push([field.slice(0, equals), field.slice(equals + 1)])
      continue
    }
    path = word
  }
  return { method, path, fields }
}

const refused = (message: string): Ran => ({ exitCode: 1, text: `gh: ${message}\n` })

export const fakeGithubApi = (args: { bare: string; faults: FakeGithubFaults }) => {
  const { bare, faults } = args
  const requests: ReturnType<typeof requestOf>[] = []
  const git = (argv: string[], input?: string) =>
    spawned({ argv: ['git', ...argv], cwd: bare, env: BOT_ENV, input })

  const createCommit = async (request: ReturnType<typeof requestOf>): Promise<Ran> => {
    const valueOf = (name: string) =>
      request.fields.filter(([key]) => key === name).map(([, value]) => value)
    const parents = valueOf('parents[]').flatMap((parent) => ['-p', parent])
    const made = await git(
      ['commit-tree', valueOf('tree')[0] ?? '', ...parents, '-F', '-'],
      valueOf('message')[0] ?? '',
    )
    if (made.exitCode !== 0) return refused(`Tree SHA does not exist (HTTP 422) ${made.text}`)
    return { exitCode: 0, text: `${made.text.trim()} ${faults.unverified !== true}\n` }
  }

  const updateRef = async (update: { ref: string; sha: string; old: string; why: string }) => {
    await faults.beforeRefUpdate?.()
    const failure = faults.failNextRefUpdate
    faults.failNextRefUpdate = undefined
    if (failure !== undefined) return refused(failure)
    if (update.old !== NO_SUCH_REF) {
      const forward = await git(['merge-base', '--is-ancestor', update.ref, update.sha])
      if (forward.exitCode !== 0) return refused(update.why)
    }
    const moved = await git([
      'update-ref',
      update.ref,
      update.sha,
      ...(update.old === '' ? [] : [update.old]),
    ])
    return moved.exitCode === 0 ? { exitCode: 0, text: '{}\n' } : refused(update.why)
  }

  const handle = async (argv: readonly string[]): Promise<Ran> => {
    const request = requestOf(argv)
    requests.push(request)
    const field = (name: string) => request.fields.find(([key]) => key === name)?.[1] ?? ''
    if (request.method === 'POST' && request.path === 'repos/acme/widgets/git/commits') {
      return await createCommit(request)
    }
    if (request.method === 'POST' && request.path === 'repos/acme/widgets/git/refs') {
      return await updateRef({
        ref: field('ref'),
        sha: field('sha'),
        old: NO_SUCH_REF,
        why: 'Reference already exists (HTTP 422)',
      })
    }
    const patched = /^repos\/acme\/widgets\/git\/(refs\/heads\/.+)$/.exec(request.path)
    if (request.method === 'PATCH' && patched !== null && field('force') === 'false') {
      return await updateRef({
        ref: decodeURIComponent(patched[1] ?? ''),
        sha: field('sha'),
        old: '',
        why: 'Update is not a fast forward (HTTP 422)',
      })
    }
    return refused(`Not Found (HTTP 404) ${request.method} ${request.path}`)
  }

  const commitsCreated = () =>
    requests.filter((request) => request.path.endsWith('/git/commits')).length

  return { handle, requests, commitsCreated }
}
