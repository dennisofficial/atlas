export enum EKpiBetter {
  Lower = 'lower',
  Higher = 'higher',
}

export enum EKpiDirection {
  Rising = 'rising',
  Falling = 'falling',
  Flat = 'flat',
}

export enum EKpiTone {
  Good = 'good',
  Bad = 'bad',
  Neutral = 'neutral',
}

export interface IKpiChange {
  delta: number
  direction: EKpiDirection
  tone: EKpiTone
}

const FLOAT_NOISE = Number.EPSILON * 16

const directionOf = ({ last, previous }: { last: number; previous: number }): EKpiDirection => {
  const noise = FLOAT_NOISE * Math.max(Math.abs(last), Math.abs(previous), 1)
  if (Math.abs(last - previous) <= noise) return EKpiDirection.Flat
  return last > previous ? EKpiDirection.Rising : EKpiDirection.Falling
}

const toneOf = (args: { direction: EKpiDirection; better: EKpiBetter }): EKpiTone => {
  if (args.direction === EKpiDirection.Flat) return EKpiTone.Neutral
  const rose = args.direction === EKpiDirection.Rising
  return rose === (args.better === EKpiBetter.Higher) ? EKpiTone.Good : EKpiTone.Bad
}

export const kpiChangeOf = (args: {
  values: readonly number[]
  better: EKpiBetter
}): IKpiChange | null => {
  const last = args.values.at(-1)
  const previous = args.values.at(-2)
  if (last === undefined || previous === undefined) return null
  const direction = directionOf({ last, previous })
  return { delta: last - previous, direction, tone: toneOf({ direction, better: args.better }) }
}
