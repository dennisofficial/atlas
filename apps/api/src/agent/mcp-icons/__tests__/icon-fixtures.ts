import { Resvg } from '@resvg/resvg-js'

export const svgOf = (args: { edge?: number; body?: string } = {}): string => {
  const edge = args.edge ?? 64
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${edge}" height="${edge}">${args.body ?? '<rect width="100%" height="100%" fill="#c33"/>'}</svg>`
}

export const pngOf = (edge: number, fill = '#3c3'): Uint8Array =>
  new Uint8Array(
    new Resvg(svgOf({ edge, body: `<rect width="${edge}" height="${edge}" fill="${fill}"/>` }))
      .render()
      .asPng(),
  )

export const dataUriOf = (args: { bytes: Uint8Array; mediaType: string }): string =>
  `data:${args.mediaType};base64,${Buffer.from(args.bytes).toString('base64')}`

export type Route = Response | (() => Response | Promise<Response>)

export const imageResponse = (bytes: Uint8Array, type = 'image/png'): Response =>
  new Response(Buffer.from(bytes), { headers: { 'content-type': type } })

export const fakeFetchOf = (routes: Record<string, Route>) => {
  const calls: string[] = []
  const fetchOf = async (input: string): Promise<Response> => {
    calls.push(input)
    const route = routes[input]
    if (route === undefined) return new Response('missing', { status: 404 })
    if (typeof route === 'function') return await route()
    return new Response(await route.clone().arrayBuffer(), route)
  }
  return { fetch: fetchOf, calls }
}

export const publicResolver = async (): Promise<string[]> => ['93.184.216.34']
