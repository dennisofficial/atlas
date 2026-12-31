import { describe, expect, it } from 'bun:test'

import {
  EVideoSource,
  videoSourceOf,
  videoSourceOnError,
  videoSourceOnLoaded,
  videoSourceOnRenewed,
  videoSourceOnUrl,
} from '../video-source'

const FIRST = 'https://blob.example/changes/abc?sig=1'
const RESIGNED = 'https://blob.example/changes/abc?sig=2'
const REPLACED = 'https://blob.example/changes/def?sig=1'

describe('video source', () => {
  it('keeps the playing url when the same video is signed again', () => {
    const source = videoSourceOf(FIRST)

    expect(videoSourceOnUrl({ source, url: RESIGNED })).toBe(source)
  })

  it('moves to a new video when the stored object changes', () => {
    expect(videoSourceOnUrl({ source: videoSourceOf(FIRST), url: REPLACED })).toEqual({
      url: REPLACED,
      state: EVideoSource.Steady,
    })
  })

  it('renews an expired url each time it expires', () => {
    let source = videoSourceOf(FIRST)
    for (const url of [RESIGNED, FIRST]) {
      source = videoSourceOnError(source)
      expect(source.state).toBe(EVideoSource.Renewing)
      source = videoSourceOnRenewed({ source, url })
      expect(source).toEqual({ url, state: EVideoSource.Renewed })
      source = videoSourceOnLoaded(source)
      expect(source.state).toBe(EVideoSource.Steady)
    }
  })

  it('gives up when a fresh url does not load either', () => {
    const renewed = videoSourceOnRenewed({
      source: videoSourceOnError(videoSourceOf(FIRST)),
      url: RESIGNED,
    })

    expect(videoSourceOnError(renewed).state).toBe(EVideoSource.Failed)
  })

  it('gives up when no fresh url comes back, or the same one does', () => {
    const source = videoSourceOnError(videoSourceOf(FIRST))

    expect(videoSourceOnRenewed({ source, url: undefined }).state).toBe(EVideoSource.Failed)
    expect(videoSourceOnRenewed({ source, url: FIRST }).state).toBe(EVideoSource.Failed)
  })

  it('ignores a renewal that arrives after the video changed', () => {
    const source = videoSourceOf(REPLACED)

    expect(videoSourceOnRenewed({ source, url: RESIGNED })).toBe(source)
  })
})
