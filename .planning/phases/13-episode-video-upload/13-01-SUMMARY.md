---
phase: 13-episode-video-upload
plan: 01
feature: Feat-28-video-podcast-rss
status: implementation-prepared-awaiting-api-release-and-manual-uat
completed: 2026-12-19
---

# Phase 13 Summary — Episode video upload card

Added an optional full-episode MP4 card to the episode File Management form with choose/drop, upload progress, size and filename feedback, separate pending/saved state, a pending local preview, and canonical saved-media preview. New episode uploads obtain the owner-bound draft reservation first. Per-editor request generations prevent late responses from affecting a reset form. Reset cancels the request, revokes preview URLs, and requests deletion of pending staging only. Save success adopts the canonical filename/size. Existing audio, trailer audio, covers, and trailer-video/YouTube flow remain separately editable.

`npm run build` passed. Existing Angular stylesheet and initial-bundle budget warnings remain. No tests were run. Desktop manual UAT is pending until API Phase 19 is merged, deployed, and verified; this implementation was prepared ahead of that release gate and must not be released first.
