import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'

import { MediaStore, type ReadDelegation } from '@dltech/atlas-media'
import type { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'

import { MediaSigner } from '../media/media-signer'
import { MemoryMediaSigningWindows } from '../media/__tests__/support'

const TRAILING_SLASH = /\/+$/

const identityCipher: Pick<SecretCipher, 'encrypt' | 'decrypt'> = {
  encrypt: (plaintext) => plaintext,
  decrypt: (sealed) => sealed,
}

export class DiskMediaStore extends MediaStore {
  private readonly root: string
  private uploads: ReturnType<typeof Bun.serve> | null = null

  constructor(args: { root: string }) {
    super()
    this.root = args.root
  }

  async issueReadDelegation(args: { validUntil: number }): Promise<ReadDelegation> {
    return {
      delegationToken: `disk-delegation-${args.validUntil}`,
      clientSigningToken: 'disk-client',
      validUntil: args.validUntil,
    }
  }

  async presignGet(args: { pathname: string }): Promise<string> {
    return this.urlOf(args.pathname)
  }

  async presignPut(args: { pathname: string }): Promise<string> {
    return this.urlOf(args.pathname)
  }

  async put(args: { pathname: string; bytes: Uint8Array }): Promise<void> {
    const path = this.pathOf(args.pathname)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, Buffer.from(args.bytes))
  }

  async head(args: { pathname: string }): Promise<{ size: number } | null> {
    const path = this.pathOf(args.pathname)
    if (!existsSync(path)) return null
    return { size: statSync(path).size }
  }

  async read(args: { pathname: string }): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(readFileSync(this.pathOf(args.pathname)))
    } catch {
      return null
    }
  }

  async delete(args: { pathnames: string[] }): Promise<void> {
    for (const pathname of args.pathnames) rmSync(this.pathOf(pathname), { force: true })
  }

  private pathOf(pathname: string): string {
    const root = resolve(this.root)
    const path = resolve(root, pathname.replace(/^\/+/, ''))
    if (path !== root && !path.startsWith(`${root}${sep}`)) {
      throw new Error(`the media pathname ${pathname} escapes the store root`)
    }
    return path
  }

  private urlOf(pathname: string): string {
    const url = new URL(`http://127.0.0.1:${this.httpServer().port}/`)
    return new URL(pathname.replace(/^\/+/, ''), url).toString()
  }

  private httpServer(): ReturnType<typeof Bun.serve> {
    if (this.uploads !== null) return this.uploads
    const server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: async (request) => {
        const pathname = decodeURIComponent(new URL(request.url).pathname)
        if (request.method === 'PUT') {
          await this.put({ pathname, bytes: new Uint8Array(await request.arrayBuffer()) })
          return new Response(null, { status: 200 })
        }
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          return new Response(null, { status: 405 })
        }
        const bytes = await this.read({ pathname })
        if (bytes === null) return new Response(null, { status: 404 })
        return new Response(request.method === 'HEAD' ? null : bytes, {
          headers: { 'content-type': 'application/octet-stream' },
        })
      },
    })
    server.unref()
    this.uploads = server
    return server
  }
}

export type DiskMedia = { store: DiskMediaStore; signer: MediaSigner }

export const diskMediaOf = (args: {
  root: string
  now?: (() => number) | undefined
}): DiskMedia => {
  const store = new DiskMediaStore({ root: args.root })
  const signer = new MediaSigner({
    store,
    windows: new MemoryMediaSigningWindows(),
    cipher: identityCipher,
    now: args.now ?? (() => Date.now()),
  })
  return { store, signer }
}

export const freshMediaRootOf = (args: { root: string }): string => {
  const root = join(args.root, 'media')
  rmSync(root, { recursive: true, force: true })
  mkdirSync(root, { recursive: true })
  return root.replace(TRAILING_SLASH, '')
}
