import { describe, expect, it } from 'bun:test'

import { ArtifactSpecError, parseSpec, specHash } from '../spec'

const buildOf = (build: Record<string, unknown>) => ({
  build: { cmd: 'bun run build', outDir: 'dist', ...build },
})

describe('parseSpec', () => {
  it('applies every default', () => {
    expect(parseSpec({})).toEqual({
      runtime: 'static',
      serve: { spa: false },
      publish: { include: [], exclude: [] },
    })
  })

  it('applies defaults inside the build block', () => {
    expect(parseSpec(buildOf({}))).toEqual({
      runtime: 'static',
      build: { runtime: 'node22', cmd: 'bun run build', outDir: 'dist', timeoutSec: 300 },
      serve: { spa: false },
      publish: { include: [], exclude: [] },
    })
  })

  it('accepts a worker runtime with a main module under the worker folder', () => {
    const spec = parseSpec({ runtime: 'worker', worker: { main: '_worker/worker.js' } })

    expect(spec.runtime).toBe('worker')
    expect(spec.worker?.main).toBe('_worker/worker.js')
  })

  it.each([
    { name: 'a worker runtime with no main', raw: { runtime: 'worker' } },
    {
      name: 'a main module outside the worker folder',
      raw: { runtime: 'worker', worker: { main: 'index.js' } },
    },
    {
      name: 'an escaping main module',
      raw: { runtime: 'worker', worker: { main: '_worker/../index.js' } },
    },
  ])('rejects $name', ({ raw }) => {
    expect(() => parseSpec(raw)).toThrow(ArtifactSpecError)
  })

  it('accepts a nested outDir and a notFound page', () => {
    const spec = parseSpec({
      ...buildOf({ outDir: 'packages/site/dist' }),
      serve: { spa: true, notFound: '404.html' },
    })
    expect(spec.build?.outDir).toBe('packages/site/dist')
    expect(spec.serve.notFound).toBe('404.html')
  })

  it.each([
    { name: 'an absolute outDir', raw: buildOf({ outDir: '/dist' }) },
    { name: 'an escaping outDir', raw: buildOf({ outDir: '../dist' }) },
    { name: 'a dot outDir', raw: buildOf({ outDir: '.' }) },
    { name: 'an empty outDir', raw: buildOf({ outDir: '' }) },
    { name: 'a missing cmd', raw: { build: { outDir: 'dist' } } },
    { name: 'an unknown runtime', raw: buildOf({ runtime: 'node20' }) },
    { name: 'a short timeout', raw: buildOf({ timeoutSec: 9 }) },
    { name: 'a long timeout', raw: buildOf({ timeoutSec: 901 }) },
    { name: 'a fractional timeout', raw: buildOf({ timeoutSec: 30.5 }) },
    { name: 'an escaping notFound', raw: { serve: { notFound: '../index.html' } } },
    { name: 'an absolute notFound', raw: { serve: { notFound: '/index.html' } } },
    { name: 'a non-array include', raw: { publish: { include: 'src' } } },
  ])('rejects $name', ({ raw }) => {
    expect(() => parseSpec(raw)).toThrow(ArtifactSpecError)
  })
})

describe('parseSpec ai env', () => {
  it('accepts an env map for a worker', () => {
    const spec = parseSpec({
      runtime: 'worker',
      worker: { main: '_worker/index.js' },
      ai: {
        env: {
          CLAUDE_TOKEN: 'anthropic:oauth',
          AI_GATEWAY_API_KEY: 'gateway',
          OPENAI_API_KEY: 'openai:api-key',
        },
      },
    })
    expect(spec.ai).toEqual({
      env: {
        CLAUDE_TOKEN: 'anthropic:oauth',
        AI_GATEWAY_API_KEY: 'gateway',
        OPENAI_API_KEY: 'openai:api-key',
      },
    })
  })

  it('requires a worker runtime', () => {
    expect(() => parseSpec({ ai: { env: { GATEWAY_KEY: 'gateway' } } })).toThrow(ArtifactSpecError)
  })

  it('refuses an empty env map', () => {
    expect(() =>
      parseSpec({ runtime: 'worker', worker: { main: '_worker/index.js' }, ai: { env: {} } }),
    ).toThrow(ArtifactSpecError)
  })

  it.each([
    { name: 'a lowercase name', env: { gateway_key: 'gateway' } },
    { name: 'a leading digit', env: { '1KEY': 'gateway' } },
    { name: 'a name with a dash', env: { 'GATEWAY-KEY': 'gateway' } },
    { name: 'an empty name', env: { '': 'gateway' } },
    { name: 'the storage binding name', env: { STORAGE: 'gateway' } },
    { name: 'the assets binding name', env: { ASSETS: 'gateway' } },
    { name: 'the realtime binding name', env: { REALTIME: 'gateway' } },
    { name: 'the artifact binding name', env: { ARTIFACT: 'gateway' } },
  ])('rejects $name', ({ env }) => {
    expect(() =>
      parseSpec({ runtime: 'worker', worker: { main: '_worker/index.js' }, ai: { env } }),
    ).toThrow(ArtifactSpecError)
  })

  it.each([
    { name: 'an unknown provider', credential: 'typesafe' },
    { name: 'an unsupported kind', credential: 'gateway:oauth' },
    { name: 'a malformed name', credential: 'anthropic:oauth:extra' },
    { name: 'an empty value', credential: '' },
  ])('rejects $name', ({ credential }) => {
    expect(() =>
      parseSpec({
        runtime: 'worker',
        worker: { main: '_worker/index.js' },
        ai: { env: { KEY: credential } },
      }),
    ).toThrow(ArtifactSpecError)
  })

  it.each([
    {
      name: 'the account id first',
      env: { CODEX_TOKEN_ACCOUNT_ID: 'gateway', CODEX_TOKEN: 'openai:oauth' },
    },
    {
      name: 'the account id last',
      env: { CODEX_TOKEN: 'openai:oauth', CODEX_TOKEN_ACCOUNT_ID: 'gateway' },
    },
    {
      name: 'a non-openai name an account id could shadow',
      env: { CLAUDE_TOKEN_ACCOUNT_ID: 'gateway', CLAUDE_TOKEN: 'anthropic:oauth' },
    },
  ])('rejects an account id name that shadows a declared name, $name', ({ env }) => {
    expect(() =>
      parseSpec({ runtime: 'worker', worker: { main: '_worker/index.js' }, ai: { env } }),
    ).toThrow(ArtifactSpecError)
  })

  it('accepts an account id name whose prefix is not declared', () => {
    const spec = parseSpec({
      runtime: 'worker',
      worker: { main: '_worker/index.js' },
      ai: { env: { CODEX_TOKEN: 'openai:oauth', CODEX_ACCOUNT_ID: 'gateway' } },
    })

    expect(spec.ai?.env).toEqual({ CODEX_TOKEN: 'openai:oauth', CODEX_ACCOUNT_ID: 'gateway' })
  })
})

describe('specHash', () => {
  it('is stable across key order', () => {
    const left = parseSpec({
      build: { cmd: 'bun run build', outDir: 'dist' },
      serve: { spa: true },
    })
    const right = parseSpec({
      serve: { spa: true },
      build: { outDir: 'dist', cmd: 'bun run build' },
    })
    expect(specHash(left)).toBe(specHash(right))
  })

  it('is stable across unset versus default', () => {
    const implicit = parseSpec({ build: { cmd: 'bun run build', outDir: 'dist' } })
    const explicit = parseSpec({
      build: { runtime: 'node22', cmd: 'bun run build', outDir: 'dist', timeoutSec: 300 },
      serve: { spa: false },
      publish: { include: [], exclude: [] },
    })
    expect(specHash(implicit)).toBe(specHash(explicit))
  })

  it('changes when the served rules change', () => {
    const plain = parseSpec({ serve: { spa: false } })
    const spa = parseSpec({ serve: { spa: true } })
    expect(specHash(plain)).not.toBe(specHash(spa))
  })

  it('produces a sha256 hex digest', () => {
    expect(specHash(parseSpec({}))).toMatch(/^[0-9a-f]{64}$/)
  })
})
