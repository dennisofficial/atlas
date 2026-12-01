export type Rgb = { r: number; g: number; b: number }

export const DARK_BACKGROUND: Rgb = { r: 0x25, g: 0x25, b: 0x25 }

export const LIGHT_BACKGROUND: Rgb = { r: 0xf2, g: 0xf2, b: 0xf2 }

export const VISIBLE_CONTRAST_FROM = 1.5

export const BLENDS_BELOW_SHARE = 0.1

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

export type RasterImage = { width: number; height: number; rgba: Uint8Array }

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

/** Alpha-weighted share of an icon's pixels that stand out from a page background, 0 for an image with no opaque pixel. */
export const visibleShareOf = (args: RasterImage & { background: Rgb }): number => {
  let weight = 0
  let visible = 0
  for (let offset = 0; offset < args.width * args.height * 4; offset += 4) {
    const alpha = args.rgba[offset + 3] ?? 0
    if (alpha === 0) continue
    weight += alpha
    const over = compositedOver({ rgba: args.rgba, offset, background: args.background })
    if (contrastRatioOf(over, args.background) >= VISIBLE_CONTRAST_FROM) visible += alpha
  }
  return weight === 0 ? 0 : visible / weight
}

export type MeasuredIcon = { file: string; visibleShare: { light: number; dark: number } }

export type ThemedIcon = { light: string; dark: string; lightEdge?: true; darkEdge?: true }

enum ETheme {
  Light = 'light',
  Dark = 'dark',
}

const blendsIn = (icon: MeasuredIcon, theme: ETheme): boolean =>
  icon.visibleShare[theme] < BLENDS_BELOW_SHARE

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
