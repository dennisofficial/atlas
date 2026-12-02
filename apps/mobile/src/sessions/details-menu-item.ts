export type TDetailsMenuItem = {
  label: string
  systemImage: 'info.circle'
}

export const detailsMenuItemOf = (): TDetailsMenuItem => ({
  label: 'Details',
  systemImage: 'info.circle',
})
