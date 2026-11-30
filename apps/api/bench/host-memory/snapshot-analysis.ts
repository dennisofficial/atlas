export type SnapshotTop = { key: string; count: number; selfBytes: number }
export type SnapshotPath = { path: string[]; treeBytes: number; selfBytes: number; name: string }

type Snapshot = {
  snapshot: {
    meta: {
      node_fields: string[]
      edge_fields: string[]
      node_types: unknown[]
      edge_types: unknown[]
    }
  }
  nodes: number[]
  edges: number[]
  strings: string[]
}

const TOP = 25

export const analyzeSnapshot = (
  raw: Snapshot,
): { byType: SnapshotTop[]; paths: SnapshotPath[] } => {
  const { meta } = raw.snapshot
  const nodeStride = meta.node_fields.length
  const edgeStride = meta.edge_fields.length
  const nodeTypes = meta.node_types[0] as string[]
  const edgeTypes = meta.edge_types[0] as string[]
  const typeAt = meta.node_fields.indexOf('type')
  const nameAt = meta.node_fields.indexOf('name')
  const sizeAt = meta.node_fields.indexOf('self_size')
  const countAt = meta.node_fields.indexOf('edge_count')
  const edgeTypeAt = meta.edge_fields.indexOf('type')
  const edgeNameAt = meta.edge_fields.indexOf('name_or_index')
  const edgeToAt = meta.edge_fields.indexOf('to_node')
  const total = raw.nodes.length / nodeStride
  const firstEdge = new Uint32Array(total + 1)
  for (let node = 0; node < total; node += 1) {
    firstEdge[node + 1] = (firstEdge[node] ?? 0) + (raw.nodes[node * nodeStride + countAt] ?? 0)
  }
  const aggregate = new Map<string, SnapshotTop>()
  for (let node = 0; node < total; node += 1) {
    const base = node * nodeStride
    const type = nodeTypes[raw.nodes[base + typeAt] ?? 0] ?? '?'
    const name =
      type === 'string' ? '(string)' : (raw.strings[raw.nodes[base + nameAt] ?? 0] ?? '?')
    const key = `${type}:${name}`
    const entry = aggregate.get(key) ?? { key, count: 0, selfBytes: 0 }
    entry.count += 1
    entry.selfBytes += raw.nodes[base + sizeAt] ?? 0
    aggregate.set(key, entry)
  }
  const parent = new Int32Array(total).fill(-1)
  const parentEdge = new Int32Array(total).fill(-1)
  const order: number[] = [0]
  parent[0] = 0
  for (let at = 0; at < order.length; at += 1) {
    const node = order[at] ?? 0
    for (let edge = firstEdge[node] ?? 0; edge < (firstEdge[node + 1] ?? 0); edge += 1) {
      const base = edge * edgeStride
      const kind = edgeTypes[raw.edges[base + edgeTypeAt] ?? 0]
      if (kind === 'weak') continue
      const target = (raw.edges[base + edgeToAt] ?? 0) / nodeStride
      if (parent[target] !== -1) continue
      parent[target] = node
      parentEdge[target] = edge
      order.push(target)
    }
  }
  const treeBytes = new Float64Array(total)
  for (let at = order.length - 1; at >= 0; at -= 1) {
    const node = order[at] ?? 0
    treeBytes[node] = (treeBytes[node] ?? 0) + (raw.nodes[node * nodeStride + sizeAt] ?? 0)
    if (node !== 0)
      treeBytes[parent[node] ?? 0] = (treeBytes[parent[node] ?? 0] ?? 0) + (treeBytes[node] ?? 0)
  }
  const label = (node: number): string => {
    const base = node * nodeStride
    const type = nodeTypes[raw.nodes[base + typeAt] ?? 0] ?? '?'
    const name = (raw.strings[raw.nodes[base + nameAt] ?? 0] ?? '?').slice(0, 60)
    const edge = parentEdge[node] ?? -1
    const via =
      edge < 0 ? '' : edgeLabel({ edge, raw, edgeStride, edgeNameAt, edgeTypeAt, edgeTypes })
    return `${via}${type === 'string' ? '"str"' : name}`
  }
  const ranked = [...order.keys()]
    .map((position) => order[position] ?? 0)
    .filter((node) => node !== 0)
    .sort((left, right) => (treeBytes[right] ?? 0) - (treeBytes[left] ?? 0))
    .slice(0, 400)
  const seen = new Set<string>()
  const paths: SnapshotPath[] = []
  for (const node of ranked) {
    const chain: string[] = []
    for (let at = node, depth = 0; at !== 0 && depth < 14; at = parent[at] ?? 0, depth += 1)
      chain.unshift(label(at))
    const key = chain.slice(0, 8).join('>')
    if (seen.has(key)) continue
    seen.add(key)
    paths.push({
      path: chain,
      treeBytes: treeBytes[node] ?? 0,
      selfBytes: raw.nodes[node * nodeStride + sizeAt] ?? 0,
      name: label(node),
    })
    if (paths.length >= TOP) break
  }
  return {
    byType: [...aggregate.values()]
      .sort((left, right) => right.selfBytes - left.selfBytes)
      .slice(0, TOP),
    paths,
  }
}

const edgeLabel = (args: {
  edge: number
  raw: Snapshot
  edgeStride: number
  edgeNameAt: number
  edgeTypeAt: number
  edgeTypes: string[]
}): string => {
  const base = args.edge * args.edgeStride
  const kind = args.edgeTypes[args.raw.edges[base + args.edgeTypeAt] ?? 0]
  const value = args.raw.edges[base + args.edgeNameAt] ?? 0
  const name =
    kind === 'element' || kind === 'hidden' ? String(value) : (args.raw.strings[value] ?? '?')
  return `[${name}]→`
}
