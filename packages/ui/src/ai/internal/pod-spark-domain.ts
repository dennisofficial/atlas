import { clamp, diskPercentOf, ramPercentOf, type PodMetricsSample } from '../pod-metrics-model'

export const POD_SPARK_DOMAIN: readonly [number, number] = [0, 100]

export interface PodSparkPoint {
  at: number
  percent: number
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
