import { ECallKind, type ToolView } from '@dltech/atlas-tool-view'
import { EToolKind } from '@dltech/atlas-ui/ai/internal/kinds'

const KIND_OF_CALL: Partial<Record<ECallKind, EToolKind>> = {
  [ECallKind.Shell]: EToolKind.Shell,
  [ECallKind.Read]: EToolKind.Read,
  [ECallKind.Search]: EToolKind.Search,
  [ECallKind.Edit]: EToolKind.Edit,
  [ECallKind.Web]: EToolKind.Web,
  [ECallKind.Skill]: EToolKind.Skill,
}

export const toolKindOf = (view: ToolView): EToolKind | undefined => KIND_OF_CALL[view.kind]
