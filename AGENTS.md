# AGENTS.md - dragaocareca-admin-ui

## Mandatory Context Loading
1. Read `docs/README.md` before any implementation.
2. Then read `docs/ARCHITECTURE.md` and `docs/CONFIGURATION.md` for the detailed UI architecture and backend contract assumptions.
3. Use the docs set as source of truth for UI architecture and backend contract assumptions.

## High-Signal Rules
- Keep business logic in backend; frontend should orchestrate API calls.
- Preserve sectioned, legacy-inspired functional layout (not minimalist placeholder UI).
- Respect auth toggle: `authBypass` in environment files.
- Verify build with `npm run build` before finalizing.

## Feature identification and delivery

- Before an implementation package starts, obtain the next unused ecosystem ID (`Feat-NN`) from `/home/jhonatt/repos/dragaocareca-ecosystem/.planning/FEATURE-REGISTER.md`. Use one ID across all repositories in the same cross-repository package; never guess or reuse an ID.
- Use `Feat-NN-short-kebab-title` for the feature branch and include the same ID/title in local GSD artifacts, commits, and PR title/body.
- Create this repository's feature branch from the latest protected remote default branch (`main`), not from another feature branch or a stale local branch.
- Keep each independent repository's changes on its own feature branch and deliver through a PR into that repository's default branch. Merge after required review/checks pass; then delete the feature branch locally and remotely when safe.
