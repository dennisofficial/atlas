const MIN_SQUARE_RATIO = 0.8

const MAX_SQUARE_RATIO = 1.25

export enum EBrandLogoType {
  Icon = 'icon',
  Logo = 'logo',
}

// https://docs.context.dev/api-reference/brand-intelligence/brand: "`light` works best in light mode, `dark` works best in dark mode, and `has_opaque_background` works in either because the image has its own background."
export enum EBrandLogoMode {
  Light = 'light',
  Dark = 'dark',
  OpaqueBackground = 'has_opaque_background',
}

export type BrandLogo = {
  url: string
  type: EBrandLogoType | `${EBrandLogoType}`
  mode: EBrandLogoMode | `${EBrandLogoMode}`
  resolution?: { aspect_ratio?: number | undefined } | undefined
}

export type BrandLogoPick = { light?: string; dark?: string }

const isSquareEnough = (logo: BrandLogo): boolean => {
  const ratio = logo.resolution?.aspect_ratio
  return ratio !== undefined && ratio >= MIN_SQUARE_RATIO && ratio <= MAX_SQUARE_RATIO
}

const isUsable = (logo: BrandLogo): boolean =>
  logo.type === EBrandLogoType.Icon || (logo.type === EBrandLogoType.Logo && isSquareEnough(logo))

const slotRankOf = (args: { logo: BrandLogo; mode: EBrandLogoMode }): number | undefined => {
  if (args.logo.mode === args.mode) return 0
  return args.logo.mode === EBrandLogoMode.OpaqueBackground ? 1 : undefined
}

const bestFor = (args: {
  logos: readonly BrandLogo[]
  mode: EBrandLogoMode
}): string | undefined => {
  const ranked = args.logos.flatMap((logo, index) => {
    const slot = slotRankOf({ logo, mode: args.mode })
    if (slot === undefined) return []
    const typeRank = logo.type === EBrandLogoType.Icon ? 0 : 1
    return [{ url: logo.url, typeRank, slot, index }]
  })
  ranked.sort((a, b) => a.typeRank - b.typeRank || a.slot - b.slot || a.index - b.index)
  return ranked[0]?.url
}

export const brandLogoPickOf = (logos: readonly BrandLogo[]): BrandLogoPick => {
  const usable = logos.filter(isUsable)
  const light = bestFor({ logos: usable, mode: EBrandLogoMode.Light })
  const dark = bestFor({ logos: usable, mode: EBrandLogoMode.Dark })
  return {
    ...(light === undefined ? {} : { light }),
    ...(dark === undefined ? {} : { dark }),
  }
}
