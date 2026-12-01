export type Rgb = { r: number; g: number; b: number }

export const DARK_BACKGROUND: Rgb = { r: 0x25, g: 0x25, b: 0x25 }

export const LIGHT_BACKGROUND: Rgb = { r: 0xf2, g: 0xf2, b: 0xf2 }

export const BLENDS_BELOW = 1.5

const OPAQUE_FROM = 128

const channelLuminance = (value: number): number => {
  const unit = value / 255
  return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
}

const luminanceOf = (colour: Rgb): number =>
  0.2126 * channelLuminance(colour.r) +
  0.7152 * channelLuminance(colour.g) +
  0.0722 * channelLuminance(colour.b)

const contrastRatioOf = (first: Rgb, second: Rgb): number => {
  const one = luminanceOf(first)
  const two = luminanceOf(second)
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05)
}

const medianOf = (values: number[]): number => {
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const high = sorted[middle] ?? 1
  if (sorted.length % 2 === 1) return high
  return ((sorted[middle - 1] ?? high) + high) / 2
}

export type RasterImage = { width: number; height: number; rgba: Uint8Array }

const isSilhouetteEdge = (args: RasterImage & { x: number; y: number }): boolean => {
  const { width, height, rgba, x, y } = args
  if (x === 0 || y === 0 || x === width - 1 || y === height - 1) return true
  const alphaAt = (px: number, py: number) => rgba[(py * width + px) * 4 + 3] ?? 0
  return (
    alphaAt(x - 1, y) < OPAQUE_FROM ||
    alphaAt(x + 1, y) < OPAQUE_FROM ||
    alphaAt(x, y - 1) < OPAQUE_FROM ||
    alphaAt(x, y + 1) < OPAQUE_FROM
  )
}

const compositedOver = (args: { rgba: Uint8Array; offset: number; background: Rgb }): Rgb => {
  const { rgba, offset, background } = args
  const cover = (rgba[offset + 3] ?? 0) / 255
  const mix = (value: number | undefined, under: number) =>
    (value ?? 0) * cover + under * (1 - cover)
  return {
    r: mix(rgba[offset], background.r),
    g: mix(rgba[offset + 1], background.g),
    b: mix(rgba[offset + 2], background.b),
  }
}

/** Median WCAG contrast of the opaque silhouette edge against a page background, 1 meaning identical. */
export const edgeContrastOf = (args: RasterImage & { background: Rgb }): number => {
  const ratios: number[] = []
  for (let y = 0; y < args.height; y += 1) {
    for (let x = 0; x < args.width; x += 1) {
      const offset = (y * args.width + x) * 4
      if ((args.rgba[offset + 3] ?? 0) < OPAQUE_FROM) continue
      if (!isSilhouetteEdge({ ...args, x, y })) continue
      const over = compositedOver({ rgba: args.rgba, offset, background: args.background })
      ratios.push(contrastRatioOf(over, args.background))
    }
  }
  return ratios.length === 0 ? 1 : medianOf(ratios)
}

export type MeasuredIcon = { file: string; contrast: { light: number; dark: number } }

export type ThemedIcon = { light: string; dark: string; lightEdge?: true; darkEdge?: true }

enum ETheme {
  Light = 'light',
  Dark = 'dark',
}

const blendsIn = (icon: MeasuredIcon, theme: ETheme): boolean => icon.contrast[theme] < BLENDS_BELOW

const pickedFor = (args: {
  own: MeasuredIcon | undefined
  other: MeasuredIcon | undefined
  theme: ETheme
}): { file: string; edge: boolean } | undefined => {
  const start = args.own ?? args.other
  if (start === undefined) return undefined
  if (!blendsIn(start, args.theme)) return { file: start.file, edge: false }
  if (args.other !== undefined && !blendsIn(args.other, args.theme)) {
    return { file: args.other.file, edge: false }
  }
  return { file: start.file, edge: true }
}

export const themedIconOf = (args: {
  light?: MeasuredIcon | undefined
  dark?: MeasuredIcon | undefined
}): ThemedIcon | undefined => {
  const light = pickedFor({ own: args.light, other: args.dark, theme: ETheme.Light })
  const dark = pickedFor({ own: args.dark, other: args.light, theme: ETheme.Dark })
  if (light === undefined || dark === undefined) return undefined
  return {
    light: light.file,
    dark: dark.file,
    ...(light.edge ? { lightEdge: true as const } : {}),
    ...(dark.edge ? { darkEdge: true as const } : {}),
  }
}
