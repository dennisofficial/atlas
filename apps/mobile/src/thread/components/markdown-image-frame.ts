export const IMAGE_MAX_HEIGHT_RATIO = 1.4

export const IMAGE_PLACEHOLDER_RATIO = 0.5625

export interface IImageFrame {
  width: number
  height: number
}

export const imageFrameOf = ({
  width,
  height,
  contentWidth,
}: {
  width: number
  height: number
  contentWidth: number
}): IImageFrame => {
  const boxWidth = Math.max(1, Math.min(width > 0 ? width : contentWidth, contentWidth))
  const ratio = width > 0 && height > 0 ? height / width : IMAGE_PLACEHOLDER_RATIO
  const boxHeight = Math.min(boxWidth * ratio, contentWidth * IMAGE_MAX_HEIGHT_RATIO)
  return { width: Math.round(boxWidth), height: Math.round(boxHeight) }
}

export const isRemoteImageSource = (source: string): boolean =>
  /^https?:\/\//i.test(source) || /^data:image\//i.test(source)
