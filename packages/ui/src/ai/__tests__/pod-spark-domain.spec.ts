import { describe, expect, it } from 'bun:test'

import { POD_SPARK_DOMAIN, podRowSparksOf, podSparkMarksPoints } from '../internal/pod-spark-domain'

describe('podRowSparksOf', () => {
  it('draws RAM as a share of the pod limit, so 0.5 of 8 GB sits low on the spark', () => {
    const sparks = podRowSparksOf({ series: [{ t: 1, cpu: 2, ramGb: 0.5 }], ramLimitGb: 8 })
    expect(sparks.ram).toEqual([{ at: 1, percent: 6.25 }])
  })

  it('draws every row on the same fixed 0-100 axis', () => {
    expect(POD_SPARK_DOMAIN).toEqual([0, 100])
  })

  it('clamps CPU and RAM to the axis', () => {
    const sparks = podRowSparksOf({ series: [{ t: 1, cpu: 250, ramGb: 20 }], ramLimitGb: 8 })
    expect(sparks.cpu).toEqual([{ at: 1, percent: 100 }])
    expect(sparks.ram).toEqual([{ at: 1, percent: 100 }])
  })

  it('draws disk only from samples that report it', () => {
    const sparks = podRowSparksOf({
      series: [
        { t: 1, cpu: 0, ramGb: 1 },
        { t: 2, cpu: 0, ramGb: 1, diskUsedGb: 5, diskLimitGb: 20 },
      ],
      ramLimitGb: 8,
    })
    expect(sparks.disk).toEqual([{ at: 2, percent: 25 }])
    expect(sparks.cpu).toHaveLength(2)
  })
})

describe('podSparkMarksPoints', () => {
  it('marks a lone sample so it shows as a dot', () => {
    expect(podSparkMarksPoints([{ at: 1 }])).toBe(true)
  })

  it('draws a plain line for a series or nothing', () => {
    expect(podSparkMarksPoints([{ at: 1 }, { at: 2 }])).toBe(false)
    expect(podSparkMarksPoints([])).toBe(false)
  })
})
