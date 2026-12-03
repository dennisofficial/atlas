import {
  ArtifactBlobStore,
  type ArtifactBlobSummary,
  type PresignedUpload,
} from './artifact-blob-store'

export class FakeArtifactBlobStore extends ArtifactBlobStore {
  readonly stored = new Map<
    string,
    { body: string | Buffer; contentType: string; lastModified: string }
  >()
  readonly requestedUploads: string[] = []
  readonly deleted: string[] = []
  private putHook: ((args: { pathname: string }) => Promise<void>) | null = null
  private removeHook: ((args: { pathnames: readonly string[] }) => Promise<void>) | null = null

  reset(): void {
    this.stored.clear()
    this.requestedUploads.length = 0
    this.deleted.length = 0
    this.putHook = null
    this.removeHook = null
  }

  beforePut(hook: (args: { pathname: string }) => Promise<void>): void {
    this.putHook = hook
  }

  beforeRemove(hook: (args: { pathnames: readonly string[] }) => Promise<void>): void {
    this.removeHook = hook
  }

  seed(args: { pathname: string; body?: string }): void {
    this.stored.set(args.pathname, {
      body: args.body ?? '',
      contentType: 'application/octet-stream',
      lastModified: new Date().toISOString(),
    })
  }

  bodyOf(pathname: string): unknown {
    const blob = this.stored.get(pathname)
    if (blob === undefined || typeof blob.body !== 'string') return undefined
    return JSON.parse(blob.body)
  }

  async presignUpload(args: { pathname: string; maxBytes: number }): Promise<PresignedUpload> {
    this.requestedUploads.push(args.pathname)
    return { url: `https://blob.test/put/${args.pathname}`, validUntil: Date.now() + 900_000 }
  }

  async presignDownload(args: { pathname: string; ttlMs: number }): Promise<string> {
    return `https://blob.test/get/${args.pathname}?ttl=${args.ttlMs}`
  }

  async put(args: {
    pathname: string
    body: string | Buffer
    contentType: string
    allowOverwrite: boolean
  }): Promise<void> {
    if (this.putHook !== null) await this.putHook({ pathname: args.pathname })
    if (!args.allowOverwrite && this.stored.has(args.pathname)) {
      throw new Error(`blob already exists: ${args.pathname}`)
    }
    this.stored.set(args.pathname, {
      body: args.body,
      contentType: args.contentType,
      lastModified: new Date().toISOString(),
    })
  }

  async read(args: { pathname: string }): Promise<Buffer | null> {
    const blob = this.stored.get(args.pathname)
    if (blob === undefined) return null
    return typeof blob.body === 'string' ? Buffer.from(blob.body) : blob.body
  }

  async delete(args: { pathname: string }): Promise<void> {
    this.deleted.push(args.pathname)
    this.stored.delete(args.pathname)
  }

  async remove(pathnames: readonly string[]): Promise<void> {
    if (this.removeHook !== null) await this.removeHook({ pathnames })
    for (const pathname of pathnames) await this.delete({ pathname })
  }

  async list(args: { prefix: string }): Promise<ArtifactBlobSummary[]> {
    return [...this.stored.entries()]
      .filter(([pathname]) => pathname.startsWith(args.prefix))
      .map(([pathname, blob]) => ({
        pathname,
        size: typeof blob.body === 'string' ? Buffer.byteLength(blob.body) : blob.body.length,
        lastModified: blob.lastModified,
      }))
  }

  async stat(args: { pathname: string }): Promise<ArtifactBlobSummary | null> {
    const listed = await this.list({ prefix: args.pathname })
    return listed.find((blob) => blob.pathname === args.pathname) ?? null
  }
}
