import { createHash } from 'node:crypto'

type StoredObject = { bytes: Uint8Array; etag: string; mode: string | null }

type S3Call = { method: string; key: string; status: number }

const md5 = (bytes: Uint8Array): string => createHash('md5').update(bytes).digest('hex')

const bare = (value: string | null): string | null => value?.replaceAll('"', '') ?? null

const encoded = (key: string): string =>
  encodeURIComponent(key).replaceAll('%2F', '/').replaceAll("'", '&apos;')

const refusal = (args: { status: number; code: string }): Response =>
  new Response(`<Error><Code>${args.code}</Code></Error>`, { status: args.status })

const halfThenBroken = (bytes: Uint8Array): ReadableStream<Uint8Array> => {
  let sent = false
  return new ReadableStream({
    pull: async (controller) => {
      if (!sent) {
        sent = true
        controller.enqueue(bytes.slice(0, Math.ceil(bytes.length / 2)))
        return
      }
      await Bun.sleep(20)
      controller.error(new Error('the connection was lost'))
    },
  })
}

export class FakeS3 {
  readonly objects = new Map<string, StoredObject>()
  readonly calls: S3Call[] = []
  before: ((call: { method: string; key: string }) => void | Promise<void>) | undefined
  down = false
  cutListing = false
  cutBody: ((call: { method: string; key: string }) => boolean) | undefined
  refuse: ((call: { method: string; key: string }) => boolean) | undefined
  pageSize = 1000
  private readonly server: ReturnType<typeof Bun.serve>

  constructor(args: { port?: number | undefined } = {}) {
    this.server = Bun.serve({
      port: args.port ?? 0,
      hostname: '127.0.0.1',
      fetch: (request) => this.serve(request),
    })
  }

  get endpoint(): string {
    return `http://127.0.0.1:${this.server.port}`
  }

  put(args: { key: string; text: string; mode?: string | undefined }): string {
    const bytes = new TextEncoder().encode(args.text)
    const etag = md5(bytes)
    this.objects.set(args.key, { bytes, etag, mode: args.mode ?? '644' })
    return etag
  }

  text(key: string): string | undefined {
    const held = this.objects.get(key)
    return held === undefined ? undefined : new TextDecoder().decode(held.bytes)
  }

  keys(prefix = ''): readonly string[] {
    return [...this.objects.keys()].filter((key) => key.startsWith(prefix)).sort()
  }

  written(key: string): number {
    return this.calls.filter(
      (call) => call.method === 'PUT' && call.key === key && call.status === 200,
    ).length
  }

  async stop(): Promise<void> {
    await this.server.stop(true)
  }

  private async serve(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const key = decodeURIComponent(url.pathname.split('/').slice(2).join('/'))
    await this.before?.({ method: request.method, key })
    const refused = this.down || this.refuse?.({ method: request.method, key }) === true
    const response = refused
      ? refusal({ status: 503, code: 'ServiceUnavailable' })
      : await this.answer({ request, url, key })
    this.calls.push({ method: request.method, key, status: response.status })
    return response
  }

  private async answer(args: { request: Request; url: URL; key: string }): Promise<Response> {
    const { request, url, key } = args
    if (request.method === 'GET' && key === '') return this.list(url)
    if (request.method === 'PUT') return await this.write({ request, key })
    const held = this.objects.get(key)
    if (request.method === 'DELETE') {
      const match = bare(request.headers.get('if-match'))
      if (match !== null && held?.etag !== match) {
        return refusal({ status: 412, code: 'PreconditionFailed' })
      }
      this.objects.delete(key)
      return new Response(null, { status: 204 })
    }
    if (held === undefined) return refusal({ status: 404, code: 'NoSuchKey' })
    const headers = {
      etag: `"${held.etag}"`,
      ...(held.mode === null ? {} : { 'x-amz-meta-mode': held.mode }),
    }
    if (request.method === 'HEAD') return new Response(null, { headers })
    const cut = this.cutBody?.({ method: request.method, key }) === true
    return new Response(cut ? halfThenBroken(held.bytes) : held.bytes.slice(), { headers })
  }

  private async write(args: { request: Request; key: string }): Promise<Response> {
    const { request, key } = args
    const source = request.headers.get('x-amz-copy-source')
    if (source !== null) {
      const from = this.objects.get(decodeURIComponent(source).split('/').slice(2).join('/'))
      if (from === undefined) return refusal({ status: 404, code: 'NoSuchKey' })
      const onlyNew = request.headers.get('cf-copy-destination-if-none-match') === '*'
      if (onlyNew && this.objects.has(key)) {
        return refusal({ status: 412, code: 'PreconditionFailed' })
      }
      this.objects.set(key, from)
      return new Response('<CopyObjectResult/>')
    }
    const bytes = new Uint8Array(await request.arrayBuffer())
    const etag = md5(bytes)
    const sent = request.headers.get('content-md5')
    if (sent !== null && Buffer.from(sent, 'base64').toString('hex') !== etag) {
      return refusal({ status: 400, code: 'BadDigest' })
    }
    const held = this.objects.get(key)
    const match = bare(request.headers.get('if-match'))
    const mustBeAbsent = request.headers.get('if-none-match') === '*'
    if ((match !== null && held?.etag !== match) || (mustBeAbsent && held !== undefined)) {
      return refusal({ status: 412, code: 'PreconditionFailed' })
    }
    this.objects.set(key, { bytes, etag, mode: request.headers.get('x-amz-meta-mode') })
    return new Response(null, { headers: { etag: `"${etag}"` } })
  }

  private list(url: URL): Response {
    const prefix = url.searchParams.get('prefix') ?? ''
    const delimiter = url.searchParams.get('delimiter')
    const start = Number(url.searchParams.get('continuation-token') ?? '0')
    const keys = this.keys(prefix)
    if (delimiter !== null) {
      const folders = new Set(
        keys.map((key) => `${prefix}${key.slice(prefix.length).split(delimiter)[0]}${delimiter}`),
      )
      const blocks = [...folders].map(
        (folder) => `<CommonPrefixes><Prefix>${encoded(folder)}</Prefix></CommonPrefixes>`,
      )
      return new Response(
        `<ListBucketResult><IsTruncated>false</IsTruncated>${blocks.join('')}</ListBucketResult>`,
      )
    }
    if (this.cutListing) return new Response('<ListBucketResult><Contents><Key>')
    const page = keys.slice(start, start + this.pageSize)
    const next = start + this.pageSize
    const blocks = page.map(
      (key) =>
        `<Contents><Key>${encoded(key)}</Key><ETag>&quot;${this.objects.get(key)?.etag}&quot;</ETag><Size>${this.objects.get(key)?.bytes.length}</Size></Contents>`,
    )
    const more =
      next < keys.length
        ? `<IsTruncated>true</IsTruncated><NextContinuationToken>${next}</NextContinuationToken>`
        : '<IsTruncated>false</IsTruncated>'
    return new Response(`<ListBucketResult>${more}${blocks.join('')}</ListBucketResult>`)
  }
}
