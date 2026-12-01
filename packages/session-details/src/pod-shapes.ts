export interface PodShape {
  vcpus: number
  memoryGb: number
}

export interface UnavailablePodShape {
  shape: PodShape
  reason: string
}
