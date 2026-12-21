export const MAX_FRAME_DEPTH = 4

export const ITEM_CAP = 5000

export const OPTION_LIMIT = 30

export const SCOPED_OPTION_LIMIT = 1000

export const TEXT_LIMIT = 300

export const NAME_LIMIT = 80

export const CONTROL_ROLES = new Set([
  'link',
  'button',
  'togglebutton',
  'textbox',
  'searchbox',
  'checkbox',
  'radio',
  'combobox',
  'listbox',
  'option',
  'slider',
  'spinbutton',
  'switch',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'treeitem',
])

export const LANDMARK_ROLES = new Set([
  'navigation',
  'main',
  'banner',
  'contentinfo',
  'complementary',
  'form',
  'dialog',
  'alertdialog',
  'region',
  'article',
  'table',
])

export const FIELD_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'listbox'])

export const CHECKABLE_ROLES = new Set(['checkbox', 'radio', 'switch'])

export const squash = (text) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()

export const cap = ({ text, limit }) => (text.length > limit ? text.slice(0, limit) : text)

export const subtreeHasControl = ({ node, childrenOf }) => {
  for (const child of childrenOf(node)) {
    const role = roleOf(child)
    if (CONTROL_ROLES.has(role) || LANDMARK_ROLES.has(role) || role === 'heading') return true
    if (subtreeHasControl({ node: child, childrenOf })) return true
  }
  return false
}

export const controlsIn = ({ node, childrenOf }) => {
  const found = []
  const gather = (current) => {
    for (const child of childrenOf(current)) {
      if (CONTROL_ROLES.has(roleOf(child))) found.push(child)
      else gather(child)
    }
  }
  gather(node)
  return found
}

export const collectOptions = ({ node, limit, childrenOf }) => {
  const found = []
  const gather = (current) => {
    for (const child of childrenOf(current)) {
      const role = roleOf(child)
      if (role === 'option' || role === 'menulistoption') {
        found.push(child)
        continue
      }
      if (
        child.ignored === true ||
        role === 'none' ||
        role === 'menulistpopup' ||
        role === 'generic' ||
        role === 'listbox'
      )
        gather(child)
    }
  }
  gather(node)
  return { options: found.slice(0, limit), rest: Math.max(0, found.length - limit) }
}

export const cellNameOf = ({ cell, childrenOf }) => {
  const parts = []
  const gather = (node) => {
    for (const child of childrenOf(node)) {
      const text = textOfNode(child)
      if (text !== '') parts.push(text)
      gather(child)
    }
  }
  gather(cell)
  return parts.join(' ')
}

export const CELL_ROLES = new Set(['cell', 'gridcell', 'columnheader', 'rowheader'])

export const rowCellsOf = ({ node, childrenOf }) => {
  const cells = []
  const gather = (cell) => {
    if (CELL_ROLES.has(roleOf(cell))) {
      cells.push(
        cap({
          text: textOfNode(cell) || cellNameOf({ cell, childrenOf, textOfNode }),
          limit: 120,
        }),
      )
      return
    }
    for (const child of childrenOf(cell)) gather(child)
  }
  for (const child of childrenOf(node)) gather(child)
  return cells
}

export const propsOf = (node) => {
  const map = new Map()
  for (const property of node.properties ?? []) {
    const value = property.value?.value
    map.set(property.name, value === undefined || value === null ? value : String(value))
  }
  return map
}

export const roleOf = (node) => String(node.role?.value ?? '').toLowerCase()

export const textOfNode = (node) =>
  squash(node.name?.value ?? node.value?.value ?? node.description?.value ?? '')

export const statesOf = ({ node, role, password }) => {
  const props = propsOf(node)
  const parts = []
  const value = squash(node.value?.value)
  if (FIELD_ROLES.has(role) && password !== true) {
    const shown = cap({ text: value, limit: 40 })
    if (shown !== '') parts.push(`value="${shown}"`)
  }
  if (CHECKABLE_ROLES.has(role)) {
    const checked = props.get('checked')
    if (checked === 'true') parts.push('checked')
    if (checked === 'false' || checked === 'mixed') parts.push('unchecked')
  }
  const expanded = props.get('expanded')
  if (expanded === 'true') parts.push('expanded')
  if (expanded === 'false' && role !== 'combobox' && role !== 'listbox') parts.push('collapsed')
  if (props.get('selected') === 'true') parts.push('selected')
  if (props.get('disabled') === 'true') parts.push('disabled')
  if (props.get('required') === 'true') parts.push('required')
  return parts
}

export const lineOf = ({ role, name, ref, states }) => {
  const head = name === '' ? role : `${role} "${name}"`
  const target = ref === undefined ? head : `${head} @${ref}`
  return states.length === 0 ? target : `${target} ${states.join(' ')}`
}

export const describeOf = ({ role, name }) => (name === '' ? role : `${role} "${name}"`)

export const optionLineOf = ({ node, name }) => {
  const props = propsOf(node)
  const states = []
  if (props.get('selected') === 'true') states.push('selected')
  if (props.get('disabled') === 'true') states.push('disabled')
  return states.length === 0 ? `option "${name}"` : `option "${name}" ${states.join(' ')}`
}

export const passwordCacheOf = (frameState) => {
  frameState.passwords ??= new Map()
  return frameState.passwords
}

export const passwordOf = async ({ frameState, sessionId, backendNodeId }) => {
  const cache = passwordCacheOf(frameState)
  const known = cache.get(backendNodeId)
  if (known !== undefined) return known
  let password = false
  try {
    const answer = await frameState.cdp.send(
      'DOM.describeNode',
      { backendNodeId, depth: 0 },
      sessionId,
    )
    const attributes = answer?.node?.attributes ?? []
    for (let index = 0; index + 1 < attributes.length; index += 2) {
      if (
        attributes[index] === 'type' &&
        String(attributes[index + 1]).toLowerCase() === 'password'
      )
        password = true
    }
  } catch {
    password = false
  }
  cache.set(backendNodeId, password)
  return password
}

export const frameNodeOf = async ({ frameState, frameId, scopedBackendNodeId }) => {
  const frame = frameState.frames.get(frameId)
  if (frame === undefined) return { missing: true }
  const parent = frame.parentId === undefined ? undefined : frameState.frames.get(frame.parentId)
  const ownsFrame = parent === undefined || parent.sessionId === frame.sessionId
  let tree
  try {
    tree = ownsFrame
      ? await frameState.cdp.send(
          'Accessibility.getFullAXTree',
          frame.parentId === undefined ? {} : { frameId },
          frame.sessionId,
        )
      : await frameState.cdp.send('Accessibility.getFullAXTree', {}, frame.sessionId)
  } catch {
    return { missing: true }
  }
  const nodes = Array.isArray(tree?.nodes) ? tree.nodes : []
  const byId = new Map(nodes.map((node) => [node.nodeId, node]))
  const root = nodes.find((node) => node.parentId === undefined) ?? nodes[0]
  return { frame, nodes, byId, root, missing: false }
}
