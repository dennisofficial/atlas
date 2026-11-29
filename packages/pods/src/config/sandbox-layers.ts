export type SandboxLayerValues = {
  vcpus: number | undefined
  memoryGb: number | undefined
  diskGb: number | undefined
}

export const resolveSandboxValues = (layers: SandboxLayerValues[]): SandboxLayerValues => {
  const sizeLayer = layers.find(
    (layer) => layer.vcpus !== undefined || layer.memoryGb !== undefined,
  )
  return {
    vcpus: layers.find((layer) => layer.vcpus !== undefined)?.vcpus,
    memoryGb: sizeLayer?.memoryGb,
    diskGb: layers.find((layer) => layer.diskGb !== undefined)?.diskGb,
  }
}
