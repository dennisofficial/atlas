import { ArrowUpRight, RotateCw, Square } from 'lucide-react-native'
import * as WebBrowser from 'expo-web-browser'

import { DetailsAction } from '../primitives/details-action'
import type { ServiceRowView } from './services-model'

export const ServiceVerbs = ({
  view,
  labelled,
  onStop,
  onRestart,
}: {
  view: ServiceRowView
  labelled: boolean
  onStop: () => void
  onRestart: () => void
}) => {
  const { preview } = view
  const handleOpen = () => {
    if (preview !== undefined) void WebBrowser.openBrowserAsync(preview.url)
  }
  return (
    <>
      {view.canAct ? (
        <>
          <DetailsAction
            label={labelled ? 'Stop' : `Stop ${view.name}`}
            icon={labelled ? undefined : Square}
            onPress={onStop}
          />
          <DetailsAction
            label={labelled ? 'Restart' : `Restart ${view.name}`}
            icon={labelled ? undefined : RotateCw}
            onPress={onRestart}
          />
        </>
      ) : null}
      {preview === undefined ? null : (
        <DetailsAction
          label={labelled ? 'Open' : `Open ${preview.label}`}
          icon={labelled ? undefined : ArrowUpRight}
          onPress={handleOpen}
        />
      )}
    </>
  )
}
