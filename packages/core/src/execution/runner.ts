export enum ERunner {
  Local = 'local',
  Cloud = 'cloud',
}

export function runnerOf(value: string | null | undefined): ERunner | undefined {
  if (value === ERunner.Local) return ERunner.Local
  if (value === ERunner.Cloud) return ERunner.Cloud
  return undefined
}
