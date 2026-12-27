---
feature: Feat-30-instagram-hashtag-curation
date: 2026-12-27
status: implementation-complete
---

# Summary

- The editor now displays transcript-grounded candidates and preselects up to five in provider editorial order.
- Candidate toggles allow swapping choices; text editing stays available and normalization caps selections at five. The reusable curation rules have their own isolated spec.
- Saved legacy hashtag lists are normalized to five when opened. Manual choices remain stable when candidate polling completes.
- Focused release workflow specs passed: 9/9, covering transcription retry status plus hashtag curation, including isolation from YouTube hashtags when candidates are absent.
- Build passed. The broad ManageComponent suite still has 24 unrelated old summary/YouTube/trailer failures; it is not the release workflow gate.
- The first build attempt exceeded the component stylesheet budget; moving the new picker styles to global `styles.scss` resolved the build error. Existing style and initial-bundle budget warnings remain.
- Admin UI PR #11 is open, with the API PR #38 and ecosystem PR #43.
