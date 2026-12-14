import {
  affectedApps,
  compareSemver,
  formatSemver,
  nextReleaseVersion,
  versionFromTag,
  workspaceClosure,
  type Semver,
} from '@dltech/atlas-core'

import { nonEmptyLines, run, workspaceManifests } from '../../../scripts/workspace-manifests'

const SDK_DIR = 'packages/sdk'
const SDK_TAG_PREFIX = 'sdk-v'

type ReleaseTag = { tag: string; version: Semver }

function latestSdkTag(tags: readonly string[]): ReleaseTag | null {
  let best: ReleaseTag | null = null
  for (const tag of tags) {
    const version = versionFromTag({ tag, prefix: SDK_TAG_PREFIX })
    if (version === null) continue
    if (best === null || compareSemver(version, best.version) > 0) best = { tag, version }
  }
  return best
}

const tags = nonEmptyLines(run(['git', 'tag', '--list', `${SDK_TAG_PREFIX}*`]))
const latest = latestSdkTag(tags)
const since = latest?.tag ?? null

const manifests = await workspaceManifests()
const dirs = workspaceClosure({ manifests, rootDir: SDK_DIR })

const subjects = nonEmptyLines(
  run(['git', 'log', `${since === null ? '' : `${since}..`}HEAD`, '--format=%s', '--', ...dirs]),
).filter((subject) => subject.length > 0)

const changedPaths =
  since === null
    ? nonEmptyLines(run(['git', 'ls-files']))
    : nonEmptyLines(run(['git', 'diff', '--name-only', `${since}..HEAD`]))

const affected = affectedApps({ manifests, apps: [SDK_DIR], changedPaths })
const next = nextReleaseVersion({
  current: latest?.version ?? null,
  subjects,
  appsAffected: affected.length > 0,
})

console.error(`sdk affected since ${since ?? 'the first commit'}: ${affected.length > 0}`)

if (next === null) {
  console.log('skip=true')
  process.exit(0)
}

const version = formatSemver(next)
console.log(`version=${version}`)
console.log(`tag=${SDK_TAG_PREFIX}${version}`)
console.log(`previous=${latest === null ? '' : formatSemver(latest.version)}`)
