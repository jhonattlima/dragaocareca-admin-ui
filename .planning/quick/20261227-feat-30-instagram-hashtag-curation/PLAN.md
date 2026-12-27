---
feature: Feat-30-instagram-hashtag-curation
date: 2026-12-27
status: implementation
---

# Feat-30 — Admin UI hashtag curation

## Goal

Show the API's transcript-grounded candidate pool, preselect up to five candidates by editorial order, and let the operator curate the final five before Save.

## Tasks

1. Make Instagram normalization and free-text editing enforce five unique hashtags.
2. Add an accessible candidate picker showing selected state and remaining capacity.
3. Selecting a candidate adds it; deselecting removes it. Manual edits remain authoritative when candidate polling completes.
4. Seed first five candidates on a new generated result or clean edit; preserve saved/manual selections on reload.
5. Explain that order is editorial relevance, not Instagram reach/popularity, and that fewer than five are valid.
6. Add an isolated curation spec to the Admin UI release workflow, then run focused specs/build according to repository gates.

## Contract

Only the selected `instagramHashtags` array is sent to the API; candidate display remains client-side and does not alter YouTube hashtag authoring.
