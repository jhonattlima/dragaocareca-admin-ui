# Feat-38 — Download full-episode video artifact (Admin UI)

## Goal and boundary

Add the saved full-episode MP4 to the existing episode artifact download dialog. The UI uses the API-owned `episode-video` selector and does not resolve or construct filesystem paths.

## Acceptance and verification

- Display a “Full episode video .mp4” option based on the persisted `episodeVideoFileName` field.
- Mark it unavailable when the saved filename is absent/empty.
- Submit only `episode-video` through the existing artifact job API when selected.
- Run the focused artifact spec, ApiService contract spec, and production build.

## Release order

The API selector must be merged and deployed before this UI release.
