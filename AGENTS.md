# Contributing

## Workflow
- `main` is always deployable. Work on a short-lived branch off `main`, merge via PR (squash).
- Branch names: `type/short-description` (e.g. `fix/hero-mobile`).

## Commits and PRs
- Conventional Commits: `type(scope): summary` — types: feat, fix, chore, refactor, docs.
- English for code, commits and PRs; user-facing copy is Spanish.
- PR description: what changes and why, in a few lines.
- Security fixes: describe the change, not the vulnerability.

## Before opening a PR
- `npm run lint` and `npx tsc --noEmit` pass.
- Schema changes: `npm run db:generate`; never edit an applied migration.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
