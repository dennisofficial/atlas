import { describe, expect, it } from 'bun:test'

import { useIconRig } from './icon-rig'

const MINUTE_MS = 60 * 1000

const missing = (index: number) => `${index.toString(16).padStart(64, '0')}.png`

describe('McpIconService bytesOf misses', () => {
  const rig = useIconRig()

  const countingService = () => {
    const { service } = rig.serviceOf({ routes: {} })
    const media = rig.media()
    const original = media.read.bind(media)
    const reads: string[] = []
    media.read = async (args) => {
      reads.push(args.pathname)
      return await original(args)
    }
    return { service, reads }
  }

  it('does not read the store again for a recent miss', async () => {
    const { service, reads } = countingService()

    expect(await service.bytesOf(missing(1))).toBeUndefined()
    expect(await service.bytesOf(missing(1))).toBeUndefined()

    expect(reads).toHaveLength(1)
  })

  it('reads the store again after five minutes', async () => {
    const { service, reads } = countingService()
    await service.bytesOf(missing(1))

    rig.advance(6 * MINUTE_MS)
    await service.bytesOf(missing(1))

    expect(reads).toHaveLength(2)
  })

  it('remembers at most 500 misses', async () => {
    const { service, reads } = countingService()
    for (let index = 0; index < 501; index += 1) await service.bytesOf(missing(index))
    expect(reads).toHaveLength(501)

    await service.bytesOf(missing(500))
    expect(reads).toHaveLength(501)

    await service.bytesOf(missing(0))
    expect(reads).toHaveLength(502)
  })
})
