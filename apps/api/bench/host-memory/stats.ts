export const percentileOf = (values: readonly number[], fraction: number): number => {
  if (values.length === 0) return 0
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? 0
}

export type Spread = { n: number; p50: number; p95: number; p99: number; max: number }

export const spreadOf = (values: readonly number[]): Spread => ({
  n: values.length,
  p50: percentileOf(values, 0.5),
  p95: percentileOf(values, 0.95),
  p99: percentileOf(values, 0.99),
  max: values.length === 0 ? 0 : Math.max(...values),
})

export const mbOf = (bytes: number): number => Math.round((bytes / 1024 / 1024) * 10) / 10
