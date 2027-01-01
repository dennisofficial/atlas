export const unlistedDecisionsOf = <TDecision extends { number: number }>({
  decisions,
  listedAbove,
}: {
  decisions: readonly TDecision[]
  listedAbove: readonly number[]
}): readonly TDecision[] => decisions.filter(({ number }) => !listedAbove.includes(number))
