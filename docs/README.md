# Docs Index - Dragao Careca Admin Web

## Production deployment

The Admin UI owns its image, blue/green Compose runtime, candidate smoke test,
promotion, and rollback through `.github/workflows/admin-ui-release.yml` and
`ops/`. It does not read `dragaocareca-deploy` checkouts or secrets and does not
join the shared API/site/bot network. Its only infrastructure integration is
the dedicated `dragaocareca_admin_ui_edge` Docker network, where the shared
Caddy edge reaches the app-owned gateway alias `admin-ui`.

Do not deploy by copying a local `dist/` directory or editing the VPS checkout
manually. For pipeline operation and rollback, see [ops/README.md](../ops/README.md).

This file remains the compressed compatibility index that older prompts and the repo’s AGENTS instructions can read first.

Canonical docs now follow the GSD-default flat `docs/*.md` layout:

- [docs/ARCHITECTURE.md](ARCHITECTURE.md)
- [docs/CONFIGURATION.md](CONFIGURATION.md)
- [docs/GETTING-STARTED.md](GETTING-STARTED.md)
- [docs/TESTING.md](TESTING.md)

## Project Summary

Angular 15 admin client for Dragao Careca episode/feed operations.

The frontend stays thin:

- backend remains source of truth for `pubDate`, feed generation, persistence, and auth validation
- frontend handles login, route protection, episode editing, media staging, feed preview, metrics, and health visibility

## Current Shell and Feature Map

- `src/app/core/auth.service.ts`
  - Google ID token exchange (`/v1/auth/google`)
  - token storage
  - profile fetch (`/v1/auth/me`)
  - frontend auth bypass handling

- `src/app/core/auth.interceptor.ts`
  - injects `Authorization: Bearer <token>`

- `src/app/core/auth.guard.ts`
  - protects dashboard routes

- `src/app/core/api.service.ts`
  - episode list/create/update/delete
  - episode media uploads and deletes, including backend-confirmed episode-audio metadata
  - feed status and preview
  - transcription status
  - generated-summary status and text
  - Spotify and YouTube metrics
  - health status

- `src/app/pages/login/*`
  - Google sign-in UI (GIS)
  - manual token fallback

- `src/app/pages/manage/*`
  - sectioned admin layout
  - episode form + table
  - optional full-episode MP4 card with drag/drop, progress, saved and pending file details, and separate saved/local previews; the new video remains staged until Save
  - file staging cards for episode audio, trailer audio, and covers; editing an episode stages replacement of one selected asset at a time, and **Update Episode** finalizes only staged replacements while retaining other files
  - episode transcription status distinguishes queued/running work from a Groq quota cooldown and displays the next automatic checkpoint retry in the operator's local time
  - current JPEG and WebP cover thumbnails in the edit form
  - a visually separate trailer-video workspace with MP4 staging, private generated preview, editable transcript, optional caption settings, and manual YouTube upload controls; for a generated candidate, that explicit action approves/replaces the canonical trailer and connected destinations before starting a private YouTube transfer
  - upload progress bars
  - YouTube private-transfer status, progress, private link, cancellation, restart-after-cancel, and retry controls displayed in the trailer-video workspace
  - delete controls only when a file is present or staged
  - guest search filter
  - pagination footer separated from rows-per-page control

- `src/app/pages/feed/*`
  - feed status and XML preview

- `src/app/pages/metrics/*`
  - Spotify and YouTube metrics dashboards

- `src/app/pages/health/*`
  - backend health menu with uptime, auth bypass, bot state, and launch queue signals

- `src/app/app.component.*`
  - background mosaic fetched from backend asset manifest

## Routing

- `/login` → login page
- `/` → dashboard shell
- child routes: `/manage`, `/feed`, `/metrics`, `/health`

## Environment and Auth Modes

### Development

- `production: false`
- `apiBaseUrl: http://localhost:3000/v1`
- `authBypass: true`

### Production

- `production: true`
- `apiBaseUrl: https://api.dragaocareca.com/v1`
- `authBypass: false`

### Normal mode

1. Google GIS returns an ID token.
2. The app posts the token to `POST /v1/auth/google`.
3. The backend returns a JWT.
4. The JWT is stored in `localStorage` and sent by the interceptor.

### Local bypass mode

When `authBypass=true`:

- the guard treats the user as authenticated
- the login screen redirects immediately to the dashboard
- `getProfile()` returns a local mock profile

### Episode form contract

- New Episode publication defaults use the latest valid episode publication date/time plus seven calendar days, preserving its local clock; an empty or invalid list falls back to the current local date/time.
- `POST /v1/episodes/:episodeId/audio` is the authority for episode-audio metadata. A completed response must include `duration` as `HH:MM:SS` and a nonnegative integer `bytes`; the browser does not infer either value from the selected file. Missing or invalid metadata fails the upload.
- The Angular form displays bytes as decimal megabytes (`1 MB = 1,000,000 bytes`) with exactly two decimal places using deterministic nonnegative half-up rounding. Duration, Bytes, and Spotify ID are native read-only fields with light-gray styling and no hint text.
- Frontend environments expose `defaultParticipants`. The editor intersects those configured names with the loaded member catalog and ignores unknown names; component logic and the API contract remain unchanged when the list is edited.
- Save requires at least one music credit with a trimmed name and at least one trimmed reference URL. The frontend gates Save early, while the API validates the same invariant on create/update.
- New Episode Save requires a non-empty YouTube Link from the completed trailer upload. The frontend disables Save until it is present, and the API enforces the same rule on create; editing existing episodes remains compatible with legacy records.

## Backend Contract Assumptions

Expected endpoints include:

- `POST /v1/auth/google`
- `GET /v1/auth/me`
- `GET /v1/episodes`
- `POST /v1/episodes`
- `PUT /v1/episodes/:episodeId`
- `DELETE /v1/episodes/:episodeId`
- `GET /v1/episodes/references`
- `GET /v1/feed/status`
- `GET /v1/feed`
- `GET /v1/feed/preview`
- `GET /v1/episodes/:episodeId/transcription`
- `POST /v1/episodes/:episodeId/transcription/groq` — retries available episode audio through the API-owned Groq provider after a transcript failure; `/transcription/whisper` remains a temporary server compatibility alias
- `GET /v1/episodes/:episodeId/episodes-generated-summary`
- `POST /v1/episodes/drafts` — authenticated trailer-video draft reservation
- `POST /v1/episodes/:episodeId/audio`
- `POST /v1/episodes/:episodeId/trailer`
- `POST /v1/episodes/:episodeId/trailer-video` — authenticated multipart MP4 staging
- `POST /v1/episodes/:episodeId/episode-video` — authenticated multipart full-episode MP4 staging; optional and committed only through episode Save
- `DELETE /v1/episodes/:episodeId/episode-video/staging` — discard pending full-episode video without removing an already-saved video
- `DELETE /v1/episodes/:episodeId/trailer-video` — removes the local trailer and associated YouTube cleanup targets
- `POST /v1/episodes/:episodeId/youtube-trailer-jobs` — starts a private job from finalized or staged draft media
- `POST /v1/episodes/:episodeId/youtube-trailer-jobs/commit` — records Save-time publication intent
- `POST /v1/episodes/:episodeId/cover`
- `POST /v1/episodes/:episodeId/cover-webp`
- `DELETE /v1/episodes/:episodeId/audio`
- `DELETE /v1/episodes/:episodeId/trailer`
- `DELETE /v1/episodes/:episodeId/cover`
- `DELETE /v1/episodes/:episodeId/cover-webp`
- `GET /health`
- `GET /v1/assets/cover-mosaic.json`
- `GET /v1/metrics/spotify`
- `GET /v1/metrics/youtube`
- `GET /v1/metrics/site-usage` — the Admin UI requests `?visitorsSeries=true` only after the operator selects **Visitantes estimados**; this returns daily visitor estimates for the selected chart range.

Media flow:

- The Angular client requests `POST /v1/episodes/drafts` with `{episodeId}` immediately before the first new-episode trailer-video upload. The API returns `{draftId, episodeId, state: "reserved", expiresAt}`; the opaque reservation is bound to the authenticated, normalized owner and expires after a bounded 24-hour window.
- Repeated reservation requests for the same hidden draft by the same owner reuse the active reservation; expired or previously consumed reservation records are replaced safely, while saved episodes remain protected from reuse.
- The client sends the MP4 as multipart field `file` to `POST /v1/episodes/:episodeId/trailer-video` with `X-Episode-Draft-Id`. The API is authoritative for positive-ID, owner, reservation, MP4 MIME/extension, and configured size validation. A new-episode response is `{episodeId, draftId, state: "staged", trailerVideoFileName: null, message}`; persisted replacements return `state: "finalized"`.
- Full-episode video uses a separate `POST /v1/episodes/:episodeId/episode-video` route and stays in server staging for both Add and Edit until Save. New episodes reuse the authenticated draft reservation; edits use the target episode ID. The API validates MP4 bytes and the configurable `EPISODE_VIDEO_MAX_BYTES` cap, returns staged byte count without exposing its path, and persists a unique canonical filename only during Save. A pending video can be discarded with the staging DELETE route without removing the previously saved video.
- The form cache retains a staged video's original filename and size label across session renewal, while the actual file remains server-side. The UI previews a selected local video with a revocable object URL and a saved video through its canonical `/media` URL. During replacement the saved video remains visible and remains the one referenced by RSS until Save succeeds.
- After staging completes, the API queues or reuses a private YouTube job in the same upload request, without waiting for title, transcript, or summary completion. The response includes its sanitized job snapshot; Angular polls it and falls back to the start endpoint only for older API responses. A temporary safe title is used until Save replaces metadata with the final form values.
- `POST /v1/episodes` consumes the same `draftId` and episode ID. On successful create, the API promotes staged bytes to the canonical server-owned `episodes/{episodeId}/trailer.mp4`, converts the hidden draft episode row, and returns the finalized response. Save then requests publication; the API updates description/title/hashtags and publishes only after private readiness.
- Replacing or deleting a trailer cancels obsolete work and asks the API-owned provider boundary to delete associated YouTube videos. Cleanup is idempotent and records retryable reconciliation state if YouTube is temporarily unavailable.
- Angular owns file selection, byte progress, private-link presentation, cancel/retry state, and display. The API owns validation, authentication/ownership, draft persistence, provider calls, staging, cleanup, promotion, rollback, and publication. `authBypass` remains a local development login toggle; it does not move these lifecycle rules into the browser.

The trailer workflow starts private YouTube transfer after staged upload. Save-time metadata/publication and provider-video cleanup are API-owned; richer hashtag authoring and artifact-download integration remain separate workflow surfaces.

Summary and automatic hashtag authoring use backend-owned provider selection. Gemini is attempted first and Groq is the automatic fallback; the frontend consumes the actual `provider` returned in each status DTO and does not infer it from environment defaults. YouTube Data API `search.list` results are advisory availability signals only: `pageInfo.totalResults` is approximate and capped at 1,000,000, so it must not be used as a popularity or hashtag-inventory ranking. The UI displays capped values as `1M+` YouTube search results.

## UI Direction

Keep the legacy-inspired sectioned layout:

- grouped sections
- form-first workflow
- operational table and status blocks

Do not regress to a minimal single-panel layout.

After a successful Save, the episode form resets all File Management progress and trailer lifecycle state. The UI shows an accessible success popup that distinguishes an episode launched immediately from one scheduled for its future `pubDate`. The read-only trailer title preview and Save-time YouTube title use `Trailer - DC <episode number> - <episode name> <hashtags>`.

## Local Runbook

```bash
npm install
npm start
```

Open:

```text
http://localhost:4200/
```

Build:

```bash
npm run build
```

Known current notes:

- the build passes
- Angular reports a metrics stylesheet budget warning
- Angular reports an initial bundle budget warning

The root shell spec is not the feature-verification source of truth. Use the focused ManageComponent, ApiService, and sibling API contract tests described in `docs/TESTING.md`.

## AI Prompt Starter

```text
Project: dragaocareca-admin-ui
Path: /home/jhonatt/repos/dragaocareca-ecosystem/apps/dragaocareca-admin-ui
Read docs/README.md first, then docs/ARCHITECTURE.md and docs/CONFIGURATION.md when implementing changes.
Preserve sectioned legacy-like admin layout.
Keep business logic on backend; frontend should call APIs only.
Respect auth toggle: environment.authBypass.
```
