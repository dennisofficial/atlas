import { NEW_PROJECT_HEADER_ACTION } from '../../../../navigation/new-project-button'
import { TabRootStack } from '../../../../navigation/tab-root-stack'

const PROJECTS_ACTIONS = [NEW_PROJECT_HEADER_ACTION]

export default function ProjectsLayout() {
  return <TabRootStack title="Projects" actions={PROJECTS_ACTIONS} />
}
