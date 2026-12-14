export abstract class SpeechAudioStore {
  abstract head(args: { pathname: string }): Promise<{ size: number } | null>
  abstract presignDownload(args: { pathname: string }): Promise<{ downloadUrl: string }>
  abstract put(args: { pathname: string; bytes: Uint8Array; contentType: string }): Promise<void>
}
