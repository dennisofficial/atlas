export enum EPublisher {
  Operator = 'operator',
  AtlasBot = 'atlas-bot',
}

export const publisherOf = (raw: string | null | undefined): EPublisher =>
  raw === EPublisher.AtlasBot ? EPublisher.AtlasBot : EPublisher.Operator
