export type PeerFamilyMember<Node> = {
  member: Node
  parent: Node
}

export const peerFamilyOf = <Node>({
  root,
  childrenOf,
}: {
  root: Node
  childrenOf: (node: Node) => readonly Node[]
}): PeerFamilyMember<Node>[] =>
  childrenOf(root).flatMap((child) => [
    { member: child, parent: root },
    ...peerFamilyOf({ root: child, childrenOf }),
  ])

export const peerParentOf = <Node>({
  roots,
  childrenOf,
  isTarget,
}: {
  roots: readonly Node[]
  childrenOf: (node: Node) => readonly Node[]
  isTarget: (node: Node) => boolean
}): Node | undefined => {
  for (const root of roots) {
    const found = peerFamilyOf({ root, childrenOf }).find(({ member }) => isTarget(member))
    if (found !== undefined) return found.parent
  }
  return undefined
}
