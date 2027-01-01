import { describe, expect, it } from 'bun:test'
import manifest from '../../../package.json'
import { VALID_ENV } from '../../_core/config/env/valid-env.fixture'
import { validatedEnvService } from '../../_core/config/env/validated-env'
import { apiVersion, deployEnvOf, isDeployedBuild } from './api-version'

const bootDeployEnvOf = (settings: Record<string, string>) =>
  deployEnvOf(validatedEnvService({ ...VALID_ENV, ...settings }))

const bootVersionOf = (settings: Record<string, string>): string =>
  apiVersion(bootDeployEnvOf(settings))

describe('api version at boot', () => {
  it('reports the Render commit the platform sets', () => {
    expect(bootVersionOf({ RENDER_GIT_COMMIT: 'abcdef1234567890' })).toBe('abcdef1')
  })

  it('prefers the image stamp over the Render commit', () => {
    expect(
      bootVersionOf({ ATLAS_APP_VERSION: 'b'.repeat(40), RENDER_GIT_COMMIT: 'abcdef1234567890' }),
    ).toBe('bbbbbbb')
  })

  it('falls back to the Vercel commit', () => {
    expect(bootVersionOf({ VERCEL_GIT_COMMIT_SHA: 'fedcba9876543210' })).toBe('fedcba9')
  })

  it('boots with empty stamps on the manifest version', () => {
    expect(
      bootVersionOf({ ATLAS_APP_VERSION: '', RENDER_GIT_COMMIT: '', VERCEL_GIT_COMMIT_SHA: '' }),
    ).toBe(manifest.version)
  })
})

describe('deployed build at boot', () => {
  it.each(['ATLAS_APP_VERSION', 'RENDER_GIT_COMMIT', 'VERCEL_GIT_COMMIT_SHA'])(
    'is a deploy when %s is stamped',
    (stamp) => {
      expect(isDeployedBuild(bootDeployEnvOf({ [stamp]: 'abcdef1234567890' }))).toBe(true)
    },
  )

  it('is not a deploy on a machine that stamps nothing', () => {
    expect(isDeployedBuild(bootDeployEnvOf({}))).toBe(false)
    expect(isDeployedBuild(bootDeployEnvOf({ RENDER_GIT_COMMIT: '' }))).toBe(false)
  })
})
