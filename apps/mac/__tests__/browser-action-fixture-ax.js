export const axTree = (spec) => {
  let seq = 100
  const nodes = []
  const visit = (node, parentId) => {
    seq += 1
    const id = String(seq)
    const entry = { nodeId: id, ignored: node.ignored === true, properties: [] }
    if (node.role !== undefined) entry.role = { type: 'role', value: node.role }
    if (node.name !== undefined) entry.name = { type: 'computedString', value: node.name }
    if (node.value !== undefined) entry.value = { type: 'computedString', value: node.value }
    if (node.backend !== undefined) entry.backendDOMNodeId = node.backend
    if (parentId !== undefined) entry.parentId = parentId
    entry.childIds = (node.children ?? []).map((child) => visit(child, id))
    for (const [name, value] of Object.entries(node.props ?? {}))
      entry.properties.push({ name, value: { type: 'booleanOrUndefined', value } })
    nodes.push(entry)
    return id
  }
  for (const node of spec) visit(node, undefined)
  return nodes
}

export const signInAx = () =>
  axTree([
    {
      role: 'RootWebArea',
      name: 'Sign in',
      backend: 1,
      children: [
        { role: 'heading', name: 'Welcome back', backend: 2, props: { level: 1 } },
        {
          role: 'navigation',
          name: '',
          backend: 3,
          children: [
            { role: 'link', name: 'Docs', backend: 4 },
            { role: 'link', name: 'Pricing', backend: 5 },
          ],
        },
        {
          role: 'main',
          name: '',
          backend: 6,
          children: [
            { role: 'StaticText', name: 'Atlas loads MCP servers from …', backend: 7 },
            {
              role: 'textbox',
              name: 'Email',
              value: 'a@b.co',
              backend: 8,
              props: { required: 'true' },
            },
            { role: 'checkbox', name: 'Remember me', backend: 9, props: { checked: 'false' } },
            { role: 'button', name: 'Sign in', backend: 10, props: { disabled: 'true' } },
          ],
        },
      ],
    },
  ])

export const fakeImage = ({ width = 1600, height = 1200 } = {}) => {
  const state = { resized: undefined, quality: undefined }
  const image = {
    isEmpty: () => false,
    getSize: () => ({ width, height }),
    resize: ({ width: nextWidth, height: nextHeight }) => {
      state.resized = { width: nextWidth, height: nextHeight }
      return image
    },
    toJPEG: (quality) => {
      state.quality = quality
      return Buffer.from('jpeg-bytes')
    },
  }
  return { image, state }
}
