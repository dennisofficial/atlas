import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'

import { messageOf } from '@dltech/atlas-core'

import {
  execCommand,
  mkdirP,
  putFileTo,
  removePath,
  statOf,
  writeTextOf,
  type DaemonCall,
  type PodCtx,
} from './pod'

export const PREVIEW_RUNNER = `
const { chromium } = require('/opt/playwright-runner/node_modules/playwright')
const [url, path] = process.argv.slice(2)
const origin = new URL(url).origin

async function capture() {
  const browser = await chromium.launch({ env: { PATH: process.env.PATH, HOME: process.cwd() } })
  try {
    const context = await browser.newContext({
      viewport: { width: 960, height: 600 },
      serviceWorkers: 'block',
    })
    await context.routeWebSocket('**/*', socket => socket.close())
    await context.route('**/*', async route => {
      const request = route.request()
      const target = new URL(request.url())
      if (request.method() !== 'GET' || target.protocol !== 'https:' || target.origin !== origin) {
        return route.abort()
      }
      const response = await route.fetch({ maxRedirects: 0, timeout: 5000 }).catch(() => null)
      if (!response || (response.status() >= 300 && response.status() < 400)) return route.abort()
      return route.fulfill({ response })
    })
    const page = await context.newPage()
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 6000 })
    if (!response?.ok()) throw new Error('Artifact unavailable')
    await page.waitForLoadState('networkidle', { timeout: 1800 }).catch(() => {})
    await page.screenshot({ path, type: 'jpeg', quality: 80 })
    await context.unrouteAll({ behavior: 'ignoreErrors' })
  } finally {
    await browser.close()
  }
}

capture().catch(() => process.exit(1))
`

export const quoted = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`

export const previewCommandOf = (args: {
  runnerPath: string
  url: string
  outPath: string
}): string => `node ${quoted(args.runnerPath)} ${quoted(args.url)} ${quoted(args.outPath)}`

export const capturePreview = async (args: {
  ctx: PodCtx
  url: string
  outPath: string
  signal: AbortSignal
}): Promise<DaemonCall<number>> => {
  const folder = dirname(args.outPath)
  const runnerPath = join(folder, 'preview.js')
  const made = await mkdirP({ ctx: args.ctx, path: folder, signal: args.signal })
  if (!made.ok) return made
  const written = await writeTextOf({
    ctx: args.ctx,
    path: runnerPath,
    content: PREVIEW_RUNNER,
    signal: args.signal,
  })
  if (!written.ok) return written
  const run = await execCommand({
    ctx: args.ctx,
    command: previewCommandOf({ runnerPath, url: args.url, outPath: args.outPath }),
    cwd: folder,
    timeoutMs: 9_000,
    signal: args.signal,
  })
  if (!run.ok) return run
  if (run.value.exitCode !== 0) {
    return { ok: false, reason: `the preview runner exited with ${String(run.value.exitCode)}` }
  }
  const stat = await statOf({ ctx: args.ctx, path: args.outPath, signal: args.signal })
  if (!stat.ok) return stat
  if (!stat.value.isFile || stat.value.size === 0 || stat.value.size > 1024 * 1024) {
    return { ok: false, reason: 'invalid preview size' }
  }
  return { ok: true, value: stat.value.size }
}

export const captureAndUploadPreview = async (args: {
  ctx: PodCtx
  url: string
  uploadUrl: string
  signal: AbortSignal
}): Promise<DaemonCall<null>> => {
  const signal = AbortSignal.any([args.signal, AbortSignal.timeout(11_000)])
  const folder = `/tmp/atlas-preview-${randomUUID()}`
  const path = join(folder, 'preview.jpg')
  try {
    const captured = await capturePreview({ ctx: args.ctx, url: args.url, outPath: path, signal })
    if (!captured.ok) return captured
    const put = await putFileTo({
      ctx: args.ctx,
      path,
      url: args.uploadUrl,
      size: captured.value,
      signal,
    })
    if (!put.ok) return put
    return { ok: true, value: null }
  } catch (error) {
    return { ok: false, reason: messageOf(error) }
  } finally {
    await removePath({ ctx: args.ctx, path: folder, signal: AbortSignal.timeout(1000) }).catch(
      () => undefined,
    )
  }
}
