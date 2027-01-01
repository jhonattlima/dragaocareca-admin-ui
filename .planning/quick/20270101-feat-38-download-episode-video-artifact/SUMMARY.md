# Feat-38 Admin UI implementation summary

- Added `episode-video` to the shared selector union and the artifact dialog as “Full episode video .mp4”.
- The option uses the saved episode DTO filename, so it is disabled when the episode has no finalized video.
- Added a focused standalone spec and included it in the Admin UI release workflow. Existing modal tests also assert seven canonical options and selector submission.

## Verification

- `npm test -- --watch=false --browsers=ChromeHeadless --include=src/app/pages/manage/episode-artifact-download.spec.ts` — 3 passed.
- `npm test -- --watch=false --browsers=ChromeHeadless --include=src/app/core/api.service.spec.ts` — 24 passed.
- Release workflow selected test command (transcription retry, hashtag curation, artifact download specs) — 12 passed.
- `npm run build` — passed, with existing CSS/bundle budget warnings.
- The broad `manage.component.spec.ts` suite currently has 11 unrelated failures in summary/trailer workflows; all artifact-download modal cases passed after adding its missing test declaration.

## Release

Pending review, merge, and UI pipeline deployment after API deployment.
