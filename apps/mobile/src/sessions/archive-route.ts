export type ArchivedHref = {
  pathname: '/archived'
  params: { projectId?: string; projectName?: string }
}

export const archivedHrefOf = ({
  projectId,
  projectName,
}: {
  projectId?: string | null | undefined
  projectName?: string | null | undefined
}): ArchivedHref => ({
  pathname: '/archived',
  params: {
    ...(projectId === null || projectId === undefined ? {} : { projectId }),
    ...(projectName === null || projectName === undefined ? {} : { projectName }),
  },
})
