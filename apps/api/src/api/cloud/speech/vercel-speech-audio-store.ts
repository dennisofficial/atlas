import { BlobNotFoundError, head, issueSignedToken, presignUrl, put } from '@vercel/blob'
import { Injectable, ServiceUnavailableException } from '@nestjs/common'

import { EnvService } from '../../../_core/config/env/env.service'
import { SpeechAudioStore } from './speech-audio-store'

const DOWNLOAD_TTL_MS = 6 * 60 * 60 * 1000

@Injectable()
export class VercelSpeechAudioStore extends SpeechAudioStore {
  constructor(private readonly env: EnvService) {
    super()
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

  async presignDownload(args: { pathname: string }): Promise<{ downloadUrl: string }> {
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
    return { downloadUrl: presignedUrl }
  }

  async put(args: { pathname: string; bytes: Uint8Array; contentType: string }): Promise<void> {
    await put(args.pathname, Buffer.from(args.bytes), {
      access: 'private',
      token: this.token(),
      contentType: args.contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
    })
  }

  private token(): string {
    const token = this.env.get('BLOB_READ_WRITE_TOKEN')
    if (!token) throw new ServiceUnavailableException('speech storage is not configured')
    return token
  }
}
