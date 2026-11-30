import { describe, expect, it } from 'bun:test'

import { brandBody, CONTEXT_DEV, request, useIconRig } from './icon-rig'

const MINUTE_MS = 60 * 1000

const hostRequest = (index: number) =>
  request({ url: `https://mcp.q${index}.example.com/sse`, name: `s${index}` })

describe('McpIconService throttling', () => {
  const rig = useIconRig()
  const { serviceOf, rowOf } = rig

  it('does not retry a host for ten minutes after a transient brand failure', async () => {
    const { service, calls } = serviceOf({
      apiKey: 'key',
      routes: { [CONTEXT_DEV]: () => new Response('nope', { status: 400 }) },
    })

    expect(await service.resolve(request())).toBeUndefined()
    expect(await service.resolve(request())).toBeUndefined()
    expect(calls).toEqual([CONTEXT_DEV])

    rig.advance(11 * MINUTE_MS)
    await service.resolve(request())
    expect(calls).toEqual([CONTEXT_DEV, CONTEXT_DEV])
  })

  it('does not retry a host in the background while it is cooling down', async () => {
    const { service, calls } = serviceOf({
      apiKey: 'key',
      routes: { [CONTEXT_DEV]: () => new Response('nope', { status: 400 }) },
    })
    await service.resolve(request())

    await service.iconsOfHosts(['mcp.linear.app'])

    expect(rig.pending()).toHaveLength(0)
    expect(calls).toEqual([CONTEXT_DEV])
  })

  it('starts at most 20 background refreshes per call', async () => {
    const { service } = serviceOf({
      apiKey: 'key',
      routes: { [CONTEXT_DEV]: () => brandBody([]) },
    })
    const hosts = Array.from({ length: 25 }, (_, index) => `mcp.h${index}.example.com`)

    await service.iconsOfHosts(hosts)

    expect(rig.pending()).toHaveLength(20)
    await Promise.all(rig.pending())
  })

  it('allows 60 context.dev lookups per owner per hour and treats the rest as transient', async () => {
    const { service, calls } = serviceOf({
      apiKey: 'key',
      routes: { [CONTEXT_DEV]: () => brandBody([]) },
    })

    for (let index = 0; index < 60; index += 1) await service.resolve(hostRequest(index))
    expect(calls).toHaveLength(60)

    await service.resolve(hostRequest(60))
    expect(calls).toHaveLength(60)
    expect(await rowOf('mcp.q60.example.com')).toBeNull()

    rig.advance(61 * MINUTE_MS)
    await service.resolve(hostRequest(60))
    expect(calls).toHaveLength(61)
    expect((await rowOf('mcp.q60.example.com'))?.outcome).toBe('none')
  })

  it('counts the lookups of each owner separately', async () => {
    const { service, calls } = serviceOf({
      apiKey: 'key',
      routes: { [CONTEXT_DEV]: () => brandBody([]) },
    })
    for (let index = 0; index < 60; index += 1) await service.resolve(hostRequest(index))

    await service.resolve({
      ...hostRequest(100),
      owner: { userId: 'someone-else', projectId: null, groupId: null },
    })

    expect(calls).toHaveLength(61)
  })
})
