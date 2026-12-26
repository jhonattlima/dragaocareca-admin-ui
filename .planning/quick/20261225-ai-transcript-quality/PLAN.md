---
feature: Feat-29-ai-transcript-quality
date: 2026-12-25
status: implementation
---

# Feat-29 — Grounded Instagram hashtag editing

Consume the updated Admin API hashtag snapshot contract, which no longer exposes arbitrary model relevance scores. The operator UI should accept and seed at most 30 Instagram hashtags, consistent with publication behavior, explain that list order indicates editorial topic priority grounded in the transcript, and state that it does not estimate Instagram reach or popularity. Keep manual editing available.

Also consume the API's optional `transcriptRetryAt` status field. While an episode transcript is pending due to Groq quota, show the next automatic retry time in the operator's local time zone and say that checkpointed progress will resume. Older API responses without this field remain compatible.

Cover the API's persisted retry timestamp with the transcription checkpoint verifier and the UI's quota-wait message with an isolated helper spec. The release workflow runs that focused retry-status spec and the production build. The full UI suite currently reports failures in existing YouTube, trailer, and summary-flow specs, so it is not a release gate.

See the ecosystem package plan at `../../../../../.planning/quick/20261225-ai-transcript-quality/PLAN.md`.
