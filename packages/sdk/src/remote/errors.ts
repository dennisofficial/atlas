/** A remote request that answered with a status the client could not use. */
export class RemoteHttpError extends Error {
  /** The status the request answered. */
  readonly status: number
  /** The URL the request went to. */
  readonly url: string

  constructor(args: { what: string; status: number; url: string; hint?: string | undefined }) {
    super(
      `The ${args.what} answered ${String(args.status)}.${args.hint === undefined ? '' : ` ${args.hint}`}`,
    )
    this.name = 'RemoteHttpError'
    this.status = args.status
    this.url = args.url
  }
}

/**
 * The server has no live run for the stream, so the message cannot be delivered: `enqueueRemote`
 * answered 404. A 404 also means the URL is wrong, so branch on this only when the URL is known.
 */
export class RemoteStreamEndedError extends RemoteHttpError {
  constructor(args: { url: string }) {
    super({ what: 'enqueue', status: 404, url: args.url })
    this.name = 'RemoteStreamEndedError'
  }
}
