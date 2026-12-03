import {
  POD_WAIT_INTERRUPTED,
  type DaemonFileSystemPort,
  type WorkspaceGate,
} from '@dltech/atlas-host'

export type GatedFiles = Pick<DaemonFileSystemPort, 'stat' | 'readBytes' | 'putFile'>

export const gatedFilesOf = (args: { files: GatedFiles; gate: WorkspaceGate }): GatedFiles => {
  const opened = async (signal?: AbortSignal): Promise<void> => {
    const workspace = await args.gate.wait(signal)
    if (workspace.state === 'aborted') throw new Error(POD_WAIT_INTERRUPTED)
    if (workspace.state === 'failed') throw new Error(workspace.message)
  }
  return {
    stat: async (params) => {
      await opened()
      return await args.files.stat(params)
    },
    readBytes: async (params) => {
      await opened()
      return await args.files.readBytes(params)
    },
    putFile: async (params) => {
      await opened(params.signal)
      return await args.files.putFile(params)
    },
  }
}
