export type ReadDelegation = {
  delegationToken: string
  clientSigningToken: string
  validUntil: number
}

export abstract class MediaStore {
  abstract issueReadDelegation(args: { validUntil: number }): Promise<ReadDelegation>

  abstract presignGet(args: {
    delegation: ReadDelegation
    pathname: string
    validUntil: number
    download?: boolean | undefined
  }): Promise<string>

  abstract presignPut(args: {
    pathname: string
    maximumSizeInBytes: number
    validUntil: number
  }): Promise<string>

  abstract put(args: {
    pathname: string
    bytes: Uint8Array
    mediaType: string
    signal?: AbortSignal | undefined
  }): Promise<void>

  abstract head(args: { pathname: string }): Promise<{ size: number } | null>

  abstract read(args: { pathname: string }): Promise<Uint8Array | null>

  abstract delete(args: { pathnames: string[] }): Promise<void>
}
