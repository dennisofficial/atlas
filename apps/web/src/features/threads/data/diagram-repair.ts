export type RepairDiagramAction = (args: {
  messageId: string
  chart: string
  error: string
  context?: string
}) => Promise<void>
