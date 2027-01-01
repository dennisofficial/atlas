const COMPACT_SCALES = [
  { size: 1e12, letter: 'T' },
  { size: 1e9, letter: 'B' },
  { size: 1e6, letter: 'M' },
]

const SMALL_DIGITS = 3
const DECIMALS = 2
const FRACTION_LIMIT = 20

const smallTextOf = (magnitude: number): string => {
  const rounded = Number(magnitude.toPrecision(SMALL_DIGITS))
  const text = String(rounded)
  if (!text.includes('e')) return text
  return rounded.toFixed(FRACTION_LIMIT).replace(/\.?0+$/, '')
}

const groupedTextOf = (magnitude: number): string => {
  const [whole = '0', fraction] = String(Number(magnitude.toFixed(DECIMALS))).split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',')
  return fraction === undefined ? grouped : `${grouped}.${fraction}`
}

const magnitudeTextOf = (magnitude: number): string => {
  if (magnitude === 0) return '0'
  if (magnitude < 1) return smallTextOf(magnitude)
  const scale = COMPACT_SCALES.find(({ size }) => magnitude >= size)
  if (scale === undefined) return groupedTextOf(magnitude)
  return `${groupedTextOf(magnitude / scale.size)}${scale.letter}`
}

export const formatKpiNumber = (value: number): string =>
  `${value < 0 ? '-' : ''}${magnitudeTextOf(Math.abs(value))}`
