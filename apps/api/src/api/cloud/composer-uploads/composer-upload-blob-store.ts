export abstract class ComposerUploadBlobStore {
  abstract presignUpload(args: {
    pathname: string
    maximumSizeInBytes: number
  }): Promise<{ uploadUrl: string; validUntil: number }>
  abstract head(args: { pathname: string }): Promise<{ size: number } | null>
  abstract read(args: { pathname: string; maxBytes: number }): Promise<Uint8Array | null>
  abstract presignDownload(args: {
    pathname: string
    forceDownload?: boolean
  }): Promise<{ downloadUrl: string }>
  abstract delete(args: { pathnames: string[] }): Promise<void>
}
