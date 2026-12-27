---
feature: Feat-30-instagram-hashtag-curation
date: 2026-12-27
status: implementation-complete
---

# Summary

- The editor now displays transcript-grounded candidates and preselects up to five in provider editorial order.
- Candidate toggles allow swapping choices; text editing stays available and normalization caps selections at five.
- Saved legacy hashtag lists are normalized to five when opened. Manual choices remain stable when candidate polling completes.
- Build passed. The ManageComponent browser suite executed 94 specs: 70 passed, 24 failed in existing summary/YouTube/trailer cases; the new curation specs passed and are unrelated to those failures.
- The first build attempt exceeded the component stylesheet budget; moving the new picker styles to global `styles.scss` resolved the build error. Existing style and initial-bundle budget warnings remain.
