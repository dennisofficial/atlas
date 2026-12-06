export enum EGroupCard {
  Plain = 'plain',
  Hovered = 'hovered',
  Selected = 'selected',
}

export const groupCardOf = (args: { selected: boolean; hovered: boolean }): EGroupCard => {
  if (args.selected) return EGroupCard.Selected
  return args.hovered ? EGroupCard.Hovered : EGroupCard.Plain
}

export const GROUP_CARD_CLASS: Record<EGroupCard, string> = {
  [EGroupCard.Plain]: '',
  [EGroupCard.Hovered]: 'bg-sidebar-accent/20',
  [EGroupCard.Selected]: 'bg-sidebar-accent/40',
}

export const isMousePointer = (pointerType: string): boolean => pointerType === 'mouse'
