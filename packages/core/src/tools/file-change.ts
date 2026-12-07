export type CapturedFileChange = {
  path: string
  before: string | null
  after: string
}

export enum EFileCaptureFault {
  SourceUnavailable = 'source_unavailable',
  InvalidText = 'invalid_text',
  OversizedSource = 'oversized_source',
}

export type FileCaptureFault = {
  path: string
  reason: EFileCaptureFault
  detail?: string | undefined
}
