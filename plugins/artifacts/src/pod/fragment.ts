import { PromptFragment } from '@dltech/atlas-core'

export class ArtifactsFragment extends PromptFragment {
  readonly id = 'artifacts.tools'

  text(): string {
    return [
      'An artifact is a small public app at a fixed URL. Its files live in one folder per artifact',
      'under the artifacts root, never inside this session\u2019s repository, and the artifact name is the',
      'folder name and the link. Start with `artifact_create`, edit the files it made, then run',
      '`artifact_push` with the same name: static HTML needs no `artifact.json`, so start there.',
      'Add `artifact.json` only to opt in: a `build` block for a bundler, or `runtime: "worker"` with',
      '`worker.main` under `_worker/` for server code, which reads the same store as `env.STORAGE`',
      'and serves the static files as `env.ASSETS`. Every page has',
      '`window.atlas.storage.get/set/delete/list` over JSON values that every visitor shares, and',
      '`artifact_data` reads or seeds it. Run `artifact_pull` to continue an artifact from another',
      'session, and `artifact_list` to see every artifact and its URL.',
    ].join('\n')
  }
}
