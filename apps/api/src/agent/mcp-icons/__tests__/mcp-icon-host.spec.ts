import { describe, expect, it } from 'bun:test'

import { imageResponse, pngOf } from './icon-fixtures'
import { request, useIconRig } from './icon-rig'

const NOT_REGISTRABLE = [
  'https://mcp.internal/sse',
  'https://tools.corp.local/sse',
  'https://github.io/sse',
  'https://co.uk/sse',
]

describe('McpIconService host eligibility', () => {
  const rig = useIconRig()
  const { database, serviceOf, rowOf } = rig

  for (const url of NOT_REGISTRABLE) {
    it(`reads and writes nothing for ${url}`, async () => {
      const origin = new URL(url).origin
      const { service, calls } = serviceOf({
        routes: { [`${origin}/icon.png`]: imageResponse(pngOf(64)) },
      })

      const icon = await service.resolve(
        request({ url, serverInfo: { icons: [{ src: `${origin}/icon.png` }] } }),
      )

      expect(icon).toBeUndefined()
      expect(calls).toEqual([])
      expect(await rowOf(new URL(url).hostname)).toBeNull()
      const server = await database().db.orm.public.McpServer.first({ id: 'srv-linear' })
      expect(server?.iconHost).toBeNull()
    })
  }

  it('does not refresh a stored host that is not registrable', async () => {
    const { service, calls } = serviceOf({ routes: {} })
    const icons = await service.iconsOfHosts(['mcp.internal', 'github.io'])
    expect(icons.size).toBe(0)
    expect(rig.pending()).toHaveLength(0)
    expect(calls).toEqual([])
  })
})
