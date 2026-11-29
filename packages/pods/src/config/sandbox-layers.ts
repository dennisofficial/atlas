export type SandboxLayerValues = {
  vcpus: number | undefined
  memoryGb: number | undefined
  diskGb: number | undefined
}

export const resolveSandboxValues = (layers: SandboxLayerValues[]): SandboxLayerValues => {
  const sizeLayer = layers.find((layer) => layer.vcpus !== undefined)
  return {
    vcpus: sizeLayer?.vcpus,
    memoryGb: sizeLayer?.memoryGb,
    diskGb: layers.find((layer) => layer.diskGb !== undefined)?.diskGb,
  }
}
