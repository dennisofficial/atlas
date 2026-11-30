const END_SLACK = 24

export interface IScrollMetrics {
  contentOffset: { y: number }
  contentSize: { height: number }
  layoutMeasurement: { height: number }
}

export const isAtScrollEnd = ({
  contentOffset,
  contentSize,
  layoutMeasurement,
}: IScrollMetrics): boolean =>
  contentOffset.y + layoutMeasurement.height >= contentSize.height - END_SLACK

export const followsTranscript = ({ following, after }: { following: boolean; after: string }) =>
  following && after === ''
