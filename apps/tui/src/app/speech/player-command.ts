export type PlayerKind = 'mpv' | 'ffplay' | 'afplay'

export type PlayerCommand = { command: string; args: readonly string[] }

export type PlayerProcess = {
  onExit: (handler: (code: number | null) => void) => void
  kill: () => void
}

export const SPEECH_PLAYER_MISSING = 'Read aloud needs mpv, ffplay or afplay'

const CHAIN: readonly PlayerKind[] = ['mpv', 'ffplay', 'afplay']

const secondsOf = (ms: number): string => (ms / 1000).toFixed(3)

export function playerKindOf(binaries: ReadonlySet<string>): PlayerKind | null {
  return CHAIN.find((kind) => binaries.has(kind)) ?? null
}

export function playerCommandOf(args: {
  kind: PlayerKind
  file: string
  rate: number
  fromMs: number
}): PlayerCommand {
  const speed = String(args.rate)
  if (args.kind === 'mpv') {
    return {
      command: 'mpv',
      args: [
        '--no-video',
        '--really-quiet',
        `--speed=${speed}`,
        `--start=${secondsOf(args.fromMs)}`,
        args.file,
      ],
    }
  }
  if (args.kind === 'ffplay') {
    return {
      command: 'ffplay',
      args: [
        '-nodisp',
        '-autoexit',
        '-loglevel',
        'quiet',
        '-ss',
        secondsOf(args.fromMs),
        '-af',
        `atempo=${speed}`,
        args.file,
      ],
    }
  }
  return { command: 'afplay', args: ['-r', speed, args.file] }
}

export function restartsSentenceOnResume(kind: PlayerKind): boolean {
  return kind === 'afplay'
}

const MPEG1_BITRATES = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
] as const

const MPEG2_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0] as const

const SAMPLE_RATES: Record<number, readonly number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
}

const ID3_HEADER_BYTES = 10

const isId3 = (bytes: Uint8Array): boolean =>
  bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33

const id3SizeOf = (bytes: Uint8Array): number => {
  if (!isId3(bytes) || bytes.length < ID3_HEADER_BYTES) return 0
  const size =
    ((bytes[6] as number) & 0x7f) * 0x200000 +
    ((bytes[7] as number) & 0x7f) * 0x4000 +
    ((bytes[8] as number) & 0x7f) * 0x80 +
    ((bytes[9] as number) & 0x7f)
  return size + ID3_HEADER_BYTES
}

type FrameHeader = {
  at: number
  version: 3 | 2 | 0
  bitrateBps: number
  sampleRate: number
  samplesPerFrame: number
}

const frameHeaderOf = (bytes: Uint8Array, at: number): FrameHeader | null => {
  const second = bytes[at + 1]
  const third = bytes[at + 2]
  if (bytes[at] !== 0xff || second === undefined || third === undefined) return null
  if ((second & 0xe0) !== 0xe0) return null
  const version = ((second >> 3) & 0x03) as 0 | 1 | 2 | 3
  const layer = (second >> 1) & 0x03
  if (version === 1 || layer !== 1) return null
  const bitrateIndex = (third >> 4) & 0x0f
  const sampleRateIndex = (third >> 2) & 0x03
  if (bitrateIndex === 0 || bitrateIndex === 0x0f || sampleRateIndex === 3) return null
  const table = version === 3 ? MPEG1_BITRATES : MPEG2_BITRATES
  const sampleRate = SAMPLE_RATES[version]?.[sampleRateIndex]
  const bitrateKbps = table[bitrateIndex]
  if (sampleRate === undefined || bitrateKbps === undefined || bitrateKbps === 0) return null
  return {
    at,
    version: version as 3 | 2 | 0,
    bitrateBps: bitrateKbps * 1000,
    sampleRate,
    samplesPerFrame: version === 3 ? 1152 : 576,
  }
}

const firstFrameOf = (bytes: Uint8Array, from: number): FrameHeader | null => {
  for (let at = from; at + 3 < bytes.length; at += 1) {
    const header = frameHeaderOf(bytes, at)
    if (header !== null) return header
  }
  return null
}

const ascii = (bytes: Uint8Array, at: number, text: string): boolean => {
  for (let offset = 0; offset < text.length; offset += 1) {
    if (bytes[at + offset] !== text.charCodeAt(offset)) return false
  }
  return true
}

const bigEndianOf = (bytes: Uint8Array, at: number): number =>
  ((bytes[at] as number) << 24) |
  ((bytes[at + 1] as number) << 16) |
  ((bytes[at + 2] as number) << 8) |
  (bytes[at + 3] as number)

const frameCountOf = (bytes: Uint8Array, header: FrameHeader): number | null => {
  const limit = Math.min(bytes.length, header.at + 200)
  for (let at = header.at + 4; at + 8 < limit; at += 1) {
    if (!ascii(bytes, at, 'Xing') && !ascii(bytes, at, 'Info')) continue
    const flags = bigEndianOf(bytes, at + 4)
    if ((flags & 0x01) === 0) return null
    const frames = bigEndianOf(bytes, at + 8)
    return frames > 0 ? frames : null
  }
  return null
}

export function mp3DurationMs(bytes: Uint8Array): number | null {
  const header = firstFrameOf(bytes, id3SizeOf(bytes))
  if (header === null) return null
  const frames = frameCountOf(bytes, header)
  if (frames !== null)
    return Math.round((frames * header.samplesPerFrame * 1000) / header.sampleRate)
  const audioBytes = bytes.length - header.at
  if (audioBytes <= 0) return null
  return Math.round((audioBytes * 8000) / header.bitrateBps)
}
