# Roadmap: Dragao Careca Admin Web

## Overview

The Angular admin client remains a thin, authenticated orchestrator over the sibling Dragao Careca API. The sectioned operator layout supports episode editing, media staging, AI-generated transcript/summary workflows, YouTube trailer publication, and backend-generated artifact downloads.

## Milestones

- ✅ **v1.0 Transcript Summary Integration** — Phases 1-3, shipped 2026-07-29
- ✅ **v1.1 Episode Artifact Downloads** — Phases 4-6, shipped 2026-07-31
- ✅ **v1.2 Trailer Video YouTube Publishing** — Phases 7-11, shipped 2026-08-21 ([archive](milestones/v1.2-ROADMAP.md))
- ✅ **v1.3 Publication UX Fixes** — Phase 12, shipped 2026-08-21 ([archive](milestones/v1.3-ROADMAP.md))

## Phases

<details>
<summary>✅ v1.0 Transcript Summary Integration (Phases 1-3) — SHIPPED 2026-07-29</summary>

- [x] Phases 1-3: Transcript Summary Integration (6 plans) — completed 2026-07-29

</details>

<details>
<summary>✅ v1.1 Episode Artifact Downloads (Phases 4-6) — SHIPPED 2026-07-31</summary>

- [x] Phase 4: Artifact Job Contract (3 plans) — completed 2026-07-31
- [x] Phase 5: Episode Download Modal (4 plans) — completed 2026-07-31
- [x] Phase 6: Browser Download & Release Validation (4 plans) — completed 2026-07-31

**Release note:** Happy-path artifact download was accepted; UI-08 recovery-matrix coverage and VAL-02 complete manual validation remain carried-forward validation debt.

</details>

<details>
<summary>✅ v1.2 Trailer Video YouTube Publishing (Phases 7-11) — SHIPPED 2026-08-21</summary>

- [x] Phase 7: Final Trailer Video Upload (3 plans) — completed 2026-08-21
- [x] Phase 8: YouTube Job Lifecycle (5 plans) — completed 2026-08-21
- [x] Phase 8.1: Episode Form Stability Patch (6 plans) — completed 2026-08-14
- [x] Phase 9: Title & Hashtag Authoring (3 plans) — completed 2026-08-21
- [x] Phase 10: Operator Workflow Integration (3 plans) — completed 2026-08-21
- [x] Phase 11: Trailer Artifact & Compatibility Release (2 plans) — completed 2026-08-21

**Release note:** All v1.2 requirements are archived as complete. ChromeHeadless browser execution and three stale sibling-API verifier expectations remain documented verification debt.

</details>

## Progress

| Milestone | Phases | Plans | Status | Completed |
|---|---:|---:|---|---|
| v1.0 Transcript Summary Integration | 1-3 | 6/6 | Shipped | 2026-07-29 |
| v1.1 Episode Artifact Downloads | 4-6 | 11/11 | Shipped | 2026-07-31 |
| v1.2 Trailer Video YouTube Publishing | 7-11 | 22/22 | Shipped | 2026-08-21 |
| v1.3 Publication UX Fixes | 12 | 2/2 | Shipped | 2026-08-21 |

| v1.4 Episode Video in RSS (Feat-28) | 13 | 0/1 | Planning | — |

## Active milestone — v1.4 Episode Video in RSS (Feat-28)

**Goal:** Add an optional full-episode MP4 card to Add/Edit Episode, with progress/details/preview and Save-time commit through the Admin API.

| Phase | Goal | Requirements | Central phase | Dependency |
|---:|---|---|---:|---|
| 13 | Add the independent episode-video upload card and integrate create/edit/save behavior | VID-UI-01–04, VID-E2E-01–02 | Ecosystem Phase 36 | API Phase 19 deployed and healthy |

**Constraints:** Preserve all other independently editable files; keep trailer MP4/YouTube workflow separate; respect API upload-size policy; desktop operator validation only; avoid buffering the full MP4 in browser memory.

## Next

Next: Start the next cycle with `$gsd-new-milestone`.
