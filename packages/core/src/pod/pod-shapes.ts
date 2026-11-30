export type PodShape = { vcpus: number; memoryGb: number }

export const AGENT37_SANDBOX_PROVIDER = 'agent37'

// https://www.agent37.com/docs/agents-api/instances/resize — resize never adjusts a shape for you,
// and the vm type is chosen by the memory as much as the cpu.
export const AGENT37_POD_SHAPES: readonly PodShape[] = [
  { vcpus: 2, memoryGb: 4 },
  { vcpus: 4, memoryGb: 8 },
  { vcpus: 4, memoryGb: 16 },
  { vcpus: 4, memoryGb: 32 },
  { vcpus: 8, memoryGb: 64 },
]

export type PodShapeUnavailability = { shape: PodShape; reason: string }

export type PodSizing = {
  cap: number
  offered: PodShape[]
  unavailable: PodShapeUnavailability[]
}

export const podShapeEquals = (args: { left: PodShape; right: PodShape }): boolean =>
  args.left.vcpus === args.right.vcpus && args.left.memoryGb === args.right.memoryGb

export const podShapeLabel = (shape: PodShape): string =>
  `${shape.vcpus} vCPU, ${shape.memoryGb} GB`

export const podSizingOf = (): PodSizing => ({
  cap: AGENT37_POD_SHAPES.reduce((cap, shape) => Math.max(cap, shape.vcpus), 0),
  offered: [...AGENT37_POD_SHAPES],
  unavailable: [],
})

export const podShapeAllowed = (args: { shape: PodShape; sizing: PodSizing }): boolean =>
  args.sizing.offered.some((offered) => podShapeEquals({ left: offered, right: args.shape }))

export const podShapeOfferedAt = (args: {
  vcpus: number
  sizing: PodSizing
}): readonly PodShape[] => args.sizing.offered.filter((shape) => shape.vcpus === args.vcpus)

export const podShapeOfVcpus = (args: { vcpus: number; sizing: PodSizing }): PodShape | undefined =>
  podShapeOfferedAt(args)[0]
