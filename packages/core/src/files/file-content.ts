import { imageMediaType } from '../images/limits'
import { LineScanner, type LineRange, type LineScan } from './line-scan'
import { nativeFileMediaType } from './native'

export const FILE_HEAD_BYTES = 4096

const NUL_BYTE = 0

export enum EFileContent {
  Text = 'text',
  NotText = 'not-text',
  NotAFile = 'not-a-file',
}

/** `NotText` carries the first bytes, so a reader can tell an image or a PDF from another binary. */
export type FileContent =
  | { kind: EFileContent.Text; scan: LineScan }
  | { kind: EFileContent.NotText; head: Uint8Array }
  | { kind: EFileContent.NotAFile }

export const isTextHead = (head: Uint8Array): boolean =>
  imageMediaType(head) === null && nativeFileMediaType(head) === null && !head.includes(NUL_BYTE)

export const fileContentOf = (args: { bytes: Uint8Array; range: LineRange }): FileContent => {
  const head = args.bytes.subarray(0, FILE_HEAD_BYTES)
  if (!isTextHead(head)) return { kind: EFileContent.NotText, head }
  const scanner = new LineScanner(args.range)
  return { kind: EFileContent.Text, scan: scanner.push(args.bytes) ?? scanner.end() }
}
