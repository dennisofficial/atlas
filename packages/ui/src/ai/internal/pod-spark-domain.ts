import { clamp, diskPercentOf, ramPercentOf, type PodMetricsSample } from '../pod-metrics-model'

export const POD_SPARK_DOMAIN: readonly [number, number] = [0, 100]
export const POD_SPARK_WINDOW_MS = 15 * 60 * 1000

export interface PodSparkPoint {
  at: number
  percent: number
}

export interface PodSparkWindow {
  points: PodSparkPoint[]
  timeDomain: readonly [number, number]
}

export function podSparkWindowOf(points: readonly PodSparkPoint[]): PodSparkWindow {
  const latest = points.at(-1)
  if (latest === undefined) return { points: [], timeDomain: [0, POD_SPARK_WINDOW_MS] }
  const start = latest.at - POD_SPARK_WINDOW_MS
  return {
    points: points.filter((point) => point.at >= start),
    timeDomain: [start, latest.at],
  }
}

export interface PodRowSparks {
  cpu: PodSparkPoint[]
  ram: PodSparkPoint[]
  disk: PodSparkPoint[]
}

export function podRowSparksOf({
  series,
  ramLimitGb,
}: {
  series: readonly PodMetricsSample[]
  ramLimitGb: number
}): PodRowSparks {
  return {
    cpu: series.map((sample) => ({
      at: sample.t,
      percent: clamp({ value: sample.cpu, min: 0, max: 100 }),
    })),
    ram: series.map((sample) => ({
      at: sample.t,
      percent: ramPercentOf({ sample, limitGb: ramLimitGb }),
    })),
    disk: series
      .filter((sample) => sample.diskUsedGb !== undefined)
      .map((sample) => ({ at: sample.t, percent: diskPercentOf({ sample }) })),
  }
}

export function podSparkMarksPoints(samples: readonly unknown[]): boolean {
  return samples.length === 1
}
