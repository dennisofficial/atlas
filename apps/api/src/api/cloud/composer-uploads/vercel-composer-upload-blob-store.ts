import {
  BlobNotFoundError,
  del,
  getDownloadUrl,
  head,
  issueSignedToken,
  presignUrl,
} from '@vercel/blob'
import { Injectable, ServiceUnavailableException } from '@nestjs/common'
import { usesMultipartUpload } from '@dltech/atlas-core'
import { EnvService } from '../../../_core/config/env/env.service'
import { ComposerUploadBlobStore } from './composer-upload-blob-store'

const UPLOAD_TTL_MS = 15 * 60 * 1000
const MULTIPART_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000
const DOWNLOAD_TTL_MS = 15 * 60 * 1000

const multipartEndpointOf = (presignedUrl: string): string => {
  const url = new URL(presignedUrl)
  url.pathname = `${url.pathname.replace(/\/$/u, '')}/mpu`
  return url.toString()
}

const readAtMost = async (response: Response, maxBytes: number): Promise<Uint8Array> => {
  const body = response.body
  if (body === null) return new Uint8Array()
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (total < maxBytes) {
    const { done, value } = await reader.read()
    if (done) break
    const take = value.subarray(0, maxBytes - total)
    chunks.push(take)
    total += take.length
  }
  await reader.cancel().catch(() => undefined)
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}

@Injectable()
export class VercelComposerUploadBlobStore extends ComposerUploadBlobStore {
  constructor(private readonly env: EnvService) {
    super()
  }

  async presignUpload(args: {
    pathname: string
    maximumSizeInBytes: number
  }): Promise<{ uploadUrl: string; validUntil: number }> {
    const multipart = usesMultipartUpload(args.maximumSizeInBytes)
    const validUntil = Date.now() + (multipart ? MULTIPART_UPLOAD_TTL_MS : UPLOAD_TTL_MS)
    const constraints = { maximumSizeInBytes: args.maximumSizeInBytes }
    const signed = await issueSignedToken({
      token: this.token(),
      pathname: args.pathname,
      operations: ['put'],
      validUntil,
      ...constraints,
    })
    const { presignedUrl } = await presignUrl(signed, {
      operation: 'put',
      pathname: args.pathname,
      access: 'private',
      validUntil,
      addRandomSuffix: false,
      allowOverwrite: false,
      ...constraints,
    })
    return { uploadUrl: multipart ? multipartEndpointOf(presignedUrl) : presignedUrl, validUntil }
  }

  async head(args: { pathname: string }): Promise<{ size: number } | null> {
    try {
      const found = await head(args.pathname, { token: this.token() })
      return { size: found.size }
    } catch (error) {
      if (error instanceof BlobNotFoundError) return null
      throw error
    }
  }

  async read(args: { pathname: string; maxBytes: number }): Promise<Uint8Array | null> {
    if (args.maxBytes <= 0) return new Uint8Array()
    const { downloadUrl } = await this.presignDownload({ pathname: args.pathname })
    const response = await fetch(downloadUrl, {
      headers: { range: `bytes=0-${args.maxBytes - 1}` },
    })
    if (!response.ok) {
      if (response.status === 404) return null
      throw new ServiceUnavailableException('upload storage read failed')
    }
    return readAtMost(response, args.maxBytes)
  }

  async presignDownload(args: {
    pathname: string
    forceDownload?: boolean
  }): Promise<{ downloadUrl: string }> {
    const validUntil = Date.now() + DOWNLOAD_TTL_MS
    const signed = await issueSignedToken({
      token: this.token(),
      pathname: args.pathname,
      operations: ['get'],
      validUntil,
    })
    const { presignedUrl } = await presignUrl(signed, {
      operation: 'get',
      pathname: args.pathname,
      access: 'private',
      validUntil,
    })
    return {
      downloadUrl: args.forceDownload === true ? getDownloadUrl(presignedUrl) : presignedUrl,
    }
  }

  async delete(args: { pathnames: string[] }): Promise<void> {
    if (args.pathnames.length === 0) return
    await del(args.pathnames, { token: this.token() })
  }

  private token(): string {
    const token = this.env.get('BLOB_READ_WRITE_TOKEN')
    if (!token) throw new ServiceUnavailableException('upload storage is not configured')
    return token
  }
}
