export const ownerAvatarUrlOf = ({
  repo,
  pixels,
}: {
  repo: string | null
  pixels: number
}): string | null => {
  const owner = repo?.split('/')[0]?.trim()
  if (!owner) return null
  return `https://github.com/${encodeURIComponent(owner)}.png?size=${pixels}`
}

export const projectPictureUrlOf = ({
  photoUrl,
  repo,
  pixels,
}: {
  photoUrl: string | null | undefined
  repo: string | null
  pixels: number
}): string | null => photoUrl || ownerAvatarUrlOf({ repo, pixels })

export const projectInitialOf = (name: string): string => name.trim().slice(0, 1).toUpperCase()
