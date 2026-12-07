# Moving Atlas infrastructure to Comp AI accounts

All Atlas infrastructure moves from Dennis's personal accounts to Comp AI company accounts. Mariano (Comp AI CTO) set the policy on 2026-11-19 and gave per-service answers on 2026-11-23. The reason is company policy on security and monitoring, not a technical need.

This file is the roadmap. It is a snapshot as of 2026-11-24: check each claim against the live system before you act on it, and update this file in the same PR as each step.

## Rules

- **No downtime.** Atlas is Dennis's only coding agent. Bring the new side up next to the old one, prove it, switch, and keep the old side until the switch is verified.
- One PR per step. Merge when CI is green and the PR is mergeable.
- v1 is being deleted, not moved (trigger project `proj_yvwotwceptrneuuasamk`, `packages/harness`).
- Dennis is admin on every Comp AI account that replaces one of his.
- After a step, give each `<NAME>_COMP_AI` Atlas Cloud secret its plain name and remove the personal one.
- When a key is rotated, update every copy: the Atlas Cloud secret, the GitHub repo secret and the vendor's env. A stale repo secret `RENDER_API_KEY` blocked deploys on 2026-11-24.
- Cloudflare moves last.

## Status

| Service                                    | State           | Notes                                                                                                                                                                                                                         |
| ------------------------------------------ | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel, Upstash Redis, AI Gateway, Agent37 | Already Comp AI | Agent37 org "Comp"                                                                                                                                                                                                            |
| trigger.dev                                | Done 2026-11-24 | Org slug `bubba-ai-inc-cc01`, project "Atlas v2" `proj_wcjbubibkotgsclldnyz` (#2754, #2771). Personal projects deleted                                                                                                        |
| Resend                                     | Done 2026-11-24 | Comp AI team, domain `mail.byatlas.io` (#2762)                                                                                                                                                                                |
| Google OAuth                               | Done 2026-11-24 | Comp AI client `660901229834-…` (#2766). Old client deleted                                                                                                                                                                   |
| PostHog                                    | Done 2026-11-24 | Project "Atlas" 411591 moved into the Comp AI org, `phc_` key unchanged                                                                                                                                                       |
| PlanetScale Postgres                       | Done 2026-11-24 | Org `comp-ai`, db `atlas` (#2789). Old db deleted. pg_squeeze squeezes `GithubWebhookInbox` daily (#2819)                                                                                                                     |
| Render                                     | Done 2026-11-24 | Service`atlas-api` (`srv-dc314ot9el5s73d4igp0`) builds `apps/api/docker/Dockerfile` from the repo; migrations run as its pre-deploy command (#2860, #2869, #2876, #2878). About $27–45/month of the shared $1000 build budget |
| Expo                                       | Done 2026-11-24 | Project `@comp-ai/atlas` (`16cd56e9-a0b0-4b22-b6d2-960163c726e6`, #2826). PostHog connected with `eas integrations:posthog:connect`                                                                                           |
| Release downloads                          | Done 2026-11-24 | R2 bucket `atlas-releases` behind `install.byatlas.io/releases/...`, GitHub fallback (#2829)                                                                                                                                  |
| Apple Developer                            | Later           | Expo still signs with Dennis's personal team `9H7HK25CVR`                                                                                                                                                                     |
| GitHub repo, App, OAuth app                | Next            | See below                                                                                                                                                                                                                     |
| Cloudflare                                 | Last            | See below                                                                                                                                                                                                                     |

## Next: GitHub repo to `trycompai`, private

Dennis and Mariano agreed on 2026-11-24: move the repo and make it private. Actions minutes then bill the org, so the two macOS jobs move to Dennis's Mac mini (runner needs: `infra/mac-mini/README.md`). Dennis is a member of `trycompai`. Members may create private repos but not public ones, so the repo goes private first and then transfers without an owner's approval.
1. Let installed TUI and Mac apps update to a release that downloads from `install.byatlas.io`. Copy every older tag that must stay downloadable into R2: `bun scripts/mirror-release.ts tui-v<version> --latest`.
2. Make `dennisofficial/atlas` private, then transfer it to `trycompai`, in one sitting.
3. In the same sitting:
   - Point Render service `atlas-api` at `trycompai/atlas` (`PATCH /v1/services/<id>` with the new repo). Render's GitHub app must cover the repo: builds from the public URL stop once it is private.
   - The sandbox image: CI then publishes `ghcr.io/trycompai/atlas-sandbox`, private by default. Make it public, and change the owner in `.github/workflows/sandbox-image.yml` and `apps/api/scripts/agent37-register-template.ts`.
   - Replace the remaining `dennisofficial` owner strings (`install.sh`, workflow files).
   - Re-key the Atlas project memory from `dennisofficial/atlas` to `trycompai/atlas` (`packages/core/src/memory/repo-identity.ts`).
   - Check that a Vercel deploy of `atlas-web` and `atlas-storybook` still starts. They link the repo by id.
   - Check that the GitHub App `atlas-by-dl` covers `trycompai/atlas`, so PR and CI notices still reach Atlas.
   - Make Dennis Admin on the repo.
   - Link the Expo project `@comp-ai/atlas` to `trycompai/atlas`.
4. Attach the Mac mini as a self-hosted runner for `mac-app-rehearsal` and `mac-release` in `.github/workflows/ci.yml`. Only after the repo is private: on a public repo, fork PRs could run code on it.
5. Never create a repo at `dennisofficial/atlas` afterwards. It would break the redirects that old clients use.

## Last: Cloudflare

Dennis's personal account `042ea0a078628cea286f0c984ceccedf` holds:
- the zones `byatlas.io`, `byatlas.dev` and `byatlas.site`, registered with Cloudflare Registrar
- the Workers `install-byatlas-io` and `atlas-preview-worker`
- the R2 buckets `atlas-artifacts` and `atlas-releases`
- the preview tunnels

A Worker can't serve a zone in another account, so all of these move together. This is blocked until Dennis is admin in the Comp AI ("Bubba AI") Cloudflare account, has an account API token, and a Comp AI person can accept the three registrar transfers within 5 days. Then mint a new scoped token for `scripts/install-worker/.env.production.enc`, and update `CLOUDFLARE_*` and `ARTIFACT_S3_*` in the api and trigger tier files.

## Later: Apple

Move the App Store Connect app to the Comp AI Apple team (apple@trycomp.ai). Then upload that team's distribution certificate, provisioning profile, push key and App Store Connect key to the same Expo project. No code change is needed.

## Open items

- Check that Expo Simulators is enabled on the `comp-ai` Expo account.
- Check the Comp AI PostHog org for an empty duplicate "Atlas" project that the Expo PostHog connection may have created.
- Push the five production dotenvx keys to a Comp AI dotenvx Armor team when Dennis has a token and team name.
- Delete the unused public images `ghcr.io/dennisofficial/atlas-api:*`.
- Remove the v1 `TRIGGER_SECRET_KEY` dispatcher (`apps/api/src/_lib/trigger/trigger.module.ts`) with the v1 code.
- After all moves, Mariano may set Dennis back to member on PlanetScale and PostHog.
