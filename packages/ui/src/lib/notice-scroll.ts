export enum ENoticeScroll {
  Fits = 'fits',
  More = 'more',
  End = 'end',
}

export function noticeScrollOf({
  clientHeight,
  scrollHeight,
  scrollTop,
}: {
  clientHeight: number
  scrollHeight: number
  scrollTop: number
}): ENoticeScroll {
  const limit = scrollHeight - clientHeight
  if (clientHeight === 0 || limit <= 0.5) return ENoticeScroll.Fits
  return limit - scrollTop > 0.5 ? ENoticeScroll.More : ENoticeScroll.End
}
