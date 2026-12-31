export enum EVideoSource {
  Steady = 'steady',
  Renewing = 'renewing',
  Renewed = 'renewed',
  Failed = 'failed',
}

export type VideoSource = { url: string; state: EVideoSource }

const storedObjectOf = (url: string): string => url.replace(/[?#].*$/, '')

const isSameVideo = (args: { left: string; right: string }): boolean =>
  storedObjectOf(args.left) === storedObjectOf(args.right)

export const videoSourceOf = (url: string): VideoSource => ({ url, state: EVideoSource.Steady })

export const videoSourceOnUrl = (args: { source: VideoSource; url: string }): VideoSource =>
  isSameVideo({ left: args.source.url, right: args.url }) ? args.source : videoSourceOf(args.url)

export const videoSourceOnError = (source: VideoSource): VideoSource => ({
  ...source,
  state: source.state === EVideoSource.Steady ? EVideoSource.Renewing : EVideoSource.Failed,
})

export const videoSourceOnRenewed = (args: {
  source: VideoSource
  url: string | undefined
}): VideoSource => {
  if (args.source.state !== EVideoSource.Renewing) return args.source
  if (args.url === undefined || args.url === args.source.url)
    return { ...args.source, state: EVideoSource.Failed }
  return { url: args.url, state: EVideoSource.Renewed }
}

export const videoSourceOnLoaded = (source: VideoSource): VideoSource =>
  source.state === EVideoSource.Renewed ? videoSourceOf(source.url) : source
