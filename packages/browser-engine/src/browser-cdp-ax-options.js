import { NAME_LIMIT, cap, describeOf, propsOf, roleOf, textOfNode } from './browser-cdp-ax-lines.js'

const OPTION_CONTAINERS = new Set(['none', 'menulistpopup', 'generic', 'listbox', 'group'])

const NATIVE_POPUP_ROLE = 'menulistpopup'

export const collectOptions = ({ node, limit, childrenOf }) => {
  const found = []
  const gather = ({ current, native }) => {
    for (const child of childrenOf(current)) {
      const role = roleOf(child)
      if (role === 'option' || role === 'menulistoption') {
        found.push({ node: child, native: native || role === 'menulistoption' })
        continue
      }
      if (child.ignored === true || OPTION_CONTAINERS.has(role))
        gather({ current: child, native: native || role === NATIVE_POPUP_ROLE })
    }
  }
  gather({ current: node, native: false })
  return { options: found.slice(0, limit), rest: Math.max(0, found.length - limit) }
}

export const optionLineOf = ({ node, name, ref }) => {
  const props = propsOf(node)
  const parts = [`option "${name}"`]
  if (ref !== undefined) parts.push(`@${ref}`)
  if (props.get('selected') === 'true') parts.push('selected')
  if (props.get('disabled') === 'true') parts.push('disabled')
  return parts.join(' ')
}

export const pushOptions = ({ owner, depth, limit, childrenOf, refOfNode, push, handleOption }) => {
  const { options, rest } = collectOptions({ node: owner.node, limit, childrenOf })
  for (const { node, native } of options) {
    handleOption(node)
    const name = cap({ text: textOfNode(node), limit: NAME_LIMIT })
    const ref = native
      ? undefined
      : refOfNode({ node, describe: describeOf({ role: 'option', name }) })
    push({
      depth,
      kind: 'control',
      line: optionLineOf({ node, name, ref }),
      backendNodeId: node.backendDOMNodeId,
      role: 'option',
      name,
      ref,
      selectOwner: native ? { ref: owner.ref, role: owner.role, name: owner.name } : undefined,
    })
  }
  if (rest > 0 && owner.ref !== undefined)
    push({
      depth,
      kind: 'control',
      line: `(${rest} more options: snapshot ref ${owner.ref} to list them all)`,
    })
}
