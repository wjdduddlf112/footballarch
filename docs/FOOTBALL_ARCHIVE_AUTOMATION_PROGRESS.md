# Automation progress

Initial base main: f0196989ab2711ceba7e554fc13f73786acf138c.
Phase 1 PR #170 merged into main as e8e8f302eeb5af8ee5ca90619ccd4e4f3d76778b.
Codex audit branch had no unique commits. Corrections branch diverged with 1 unique commit; sampled manager and player image files are absent from main. Preserve for separate conflict-aware review. Concurrent main changes were confined to manager-assessments.json; no subjective rating changes in this PR.

## Continuous retry enhancement

A three-hour schedule replaces the original once-daily schedule. Transient failures are due again in 2–24 hours with exponential backoff. Provider-wide overload stops further requests in the current run; later scheduled runs continue. Error output is retained in held evidence. Positive registration and production publication still require verification. This is not a claim that the new schedule has already executed.

## Actual execution (2026-12-04 UTC)

- PR validation run 47335010571: Python unit tests, syntax, inventory and archive tests passed; collect/publish skipped.
- Live isolated PR run 47335199180: validation and collect jobs succeeded; publication skipped.
- Selected 5 players; attempted 5; all 5 held after Wikidata maxlag (query service lag 517 seconds in the provider response). No new images. Existing tests: 18/18 passed; structural baseline comparison passed. Report and individual hold reasons are in the run artifact.
- Actual local/attributed portrait inventory: 5,665 / 7,764; 2,099 without attributed catalog photos. External photo links are a separate catalog and not counted here.
- Daily schedule is now configured on main at 02:17 UTC; first scheduled run has not yet been observed. Live collection tested with zero new results only. Positive image registration, duplicate replay, automated main publication and Pages build still need real verification.
- Do not enable FOOTBALL_ARCHIVE_AUTO_PUBLISH until the publish path and actual Pages source/permissions are verified. No repository settings or credentials changed.
- Run: https://github.com/wjdduddlf112/footballarch/actions/runs/47335199180

| Phase | Status |
| --- | --- |
| 1 player photos | Scheduled code merged; isolated live zero-result test passed; positive registration and production publishing unverified |
| 2 manager photos | Pending; manager-master and manager assessment/index schemas inspected. Reuse verified playerId with exact DOB/name/nationality and rights; P6087 for corroborated coaching identity. |
| 3 emblems/symbols | Pending |
| 4 player facts | Pending; existing importer inspected |
| 5 manager facts | Pending; existing importers inspected |
| 6 matches/seasons | Pending; scorer importer inspected |
| 7 verification | Existing audit and archive tests wired and passed; expanded validators pending |

Resume from main, check first scheduled run, verify positive registration and repeat-run idempotency. Persist detailed provider errors and durable state beyond Actions cache; inspect actual Pages settings and explicit build API. Then implement Phase 2 on a separate branch. The individual held rows are in the Actions artifact/cache, not yet copied into the tracked held.json. No photos or factual records have been added to production by this automation.
