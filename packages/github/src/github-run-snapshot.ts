export type WorkflowRunSnapshot = {
  id: string
  status: string
  conclusion: string | null
  name: string
  headBranch: string
  headSha: string
  url: string
  failedJobs: readonly string[]
}
