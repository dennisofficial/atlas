export type PodDiskGrowPort = {
  maxGb: number
  request(args: { podSessionId: string; diskGb: number }): Promise<string>
}
