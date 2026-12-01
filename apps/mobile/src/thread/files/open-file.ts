import { Linking } from 'react-native'

import { openFileUri, openResolvedUri, type UrlResolver } from './file-open'

export const openFile = (uri: string | undefined): boolean =>
  openFileUri({ uri, open: (target) => Linking.openURL(target) })

export const openStoredFile = (resolve: UrlResolver): Promise<boolean> =>
  openResolvedUri({ resolve, open: (target) => Linking.openURL(target) })
