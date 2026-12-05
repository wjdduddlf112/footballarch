# Football Archive automation

## Status and safety

Phase 1 scheduled code was merged via PR #170 after offline tests and a live zero-result validation. Production publication remains unverified and disabled by default; existing subjective evaluations remain untouched. This is not an operational sign-off for all seven phases. The workflow is intended to collect eight times daily at minute 17, every three hours UTC (00:17, 03:17, 06:17, 09:17, 12:17, 15:17, 18:17, 21:17 KST); manual dispatch accepts a 1–100 identity limit. A run stages changes in an isolated checkout and validates them before any publication. No LLM, private server, paid API, or personal token is required for collection.

## Player photos

Reuse player-portrait-inventory.mjs, collect-player-portraits.py, apply-player-portraits.py and build-player-directory.mjs. The automation wrapper processes prioritized canonical IDs in groups of five, 25 identities initially, scheduled capacity adapted between 5 and 100, 60 HTTP attempts per route and group including retries, 10 minutes collection budget; the full job is capped at 25 minutes. Existing source outcomes are attached to new holds. Successful API results are cached for 14 days, persisted across runs using Actions cache. Network errors retry after 2, 4, 8, 16, then 24 hours; actual attempts occur at the next scheduled execution. Provider-specific overload opens an in-run circuit breaker and tries the next available route; when all routes or budgets are exhausted the remaining identities stay queued. The primary Wikidata path is followed by Wikipedia revision/Commons identity and media checks, and bounded Openverse candidate discovery (five player searches per run). Openverse metadata is never sufficient for automatic registration, and the two Wikimedia routes share Commons as the image verification service. Capacity doubles after a full healthy run and halves on transient errors, within 5–100; capacity persists via Actions cache. Collector error output is retained in the held evidence. Staged but unpublished entries can be retried after three hours; other failures retry 14–90 days. Changes to identity evidence permit earlier retry. No result is permanently excluded. Main runs also checkpoint retry history to the automation-state branch.

Existing source identity/club/date/citizenship and attribution checks are retained. Automated staging additionally requires Commons structured depiction of only the subject, no listed restrictions, and a license link (except Public domain). Metadata corroboration is not visual identity proof; uncertain images remain held for manual review. Original file URL and SHA1 are recorded, converted bytes are checked for duplicates. Local registered image decoding and attribution are audited; remote image health and deeper existing-image rights checks remain incomplete. No original full-sized image is stored.

## Running and publication

Local commands (from repository root with Python, Pillow, mwparserfromhell 0.7.2, Node):
- python scripts/test-automation-player-portraits.py
- python scripts/test-automation-portrait-fallback.py
- python scripts/automation-player-portraits.py --limit 5 --batch 5
- python scripts/automation-player-portraits.py --limit 5 --batch 5 --apply (only in an isolated checkout)

Pull requests execute offline validation; same-repository pull requests additionally exercise live collection for five identities in an isolated checkout with publication disabled. On main, scheduled runs, workflow-file pushes and workflow dispatch run live collection, generate an allowlisted binary patch, run archive tests and compare new structural issues against the pre-run baseline. Failed validation blocks publication. Reports and patch are uploaded to the Actions run; cache stores retry state. No-data runs do not commit or deploy.

Publication is disabled unless repository variable FOOTBALL_ARCHIVE_AUTO_PUBLISH is exactly true. The publish job checks the Pages source (legacy branch main root), verifies that main still matches the collection base, applies the tested patch, and pushes without force. Branch protection must permit the normal push; do not bypass it. It explicitly requests a Pages build and polls for the expected SHA. GitHub's default token push alone does not trigger Pages. This REST request path MUST be verified in a real run before enabling recurring publication. If Pages write or build request fails, leave automatic publication disabled and migrate to a standard custom Pages workflow with explicit deploy-pages, or use a narrowly scoped credential only if truly necessary. A failed Pages build after a successful push leaves the validated commit in main; deployment must be retried explicitly. Do not claim production has updated until build succeeds.

Repository settings observed: public repository, main default branch, auto-merge disabled; README specifies legacy Pages main/root. Actual Pages configuration and branch protection have not yet been inspected through an authorized API. No settings changed.

## Cost and operations

Standard hosted Linux runners for public repositories are free; artifacts/cache have separate quotas and retention. Eight runs daily, validation (10 min max) plus collection (25 min max), means an upper bound of 8,400 runner-minutes per 30 days excluding publication; actual usage should be measured. Artifacts retained 7 days. GitHub may evict caches; scheduled workflows in inactive public repositories are disabled after 60 days. Schedules may be delayed. No paid services or LLM usage.
- https://docs.github.com/en/actions/concepts/billing-and-usage
- https://docs.github.com/en/actions/reference/limits
- https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
- https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- https://docs.github.com/en/rest/pages/pages#request-a-github-pages-build

## Remaining phases

Manager collection reuses explicit playerId links, then checks known Wikidata identities, birth dates and singly depicted Commons files.
Club collection checks unresolved round-five records for licensed historical art covering the same country, canonical club and season. Uncertain successors and unsupported dates remain pending.
Phase 4: pinned licensed dataset ingestion with existing nationality importer; career/statistics scope and source checks.
Phase 5: existing manager import adapters with confirmed match/date/club checks.
Phase 6: source-specific match and statistics import with null/zero preservation.
Phase 7: expanded audit tests, all reference and asset validations, durable report state, periodic audit workflow.
All phases beyond initial player automation and existing audit integration remain unimplemented; never substitute fabricated values.

## Provider fallback evidence

Wikipedia fallback requires exact canonical name/alias, birth date, corroborating club and national-team context in a dated football biography revision. A national-team affiliation is not treated as legal citizenship. Commons media metadata and singleton structured depiction of the linked subject remain mandatory, as do the existing license/attribution checks. Unknown identities or rights remain held. Openverse candidates are discovery-only. Independent non-Commons automatic registration, durable state outside Actions cache, live positive registration, automatic publishing and a user-facing operations dashboard are not yet verified or complete. A passing mock test is not proof of provider availability or actual image acquisition.

## Operational handover

Run `python scripts/automation-archive-images.py managers` or `python scripts/automation-archive-images.py emblems` in an isolated checkout. Both commands apply verified changes. For players, applying a verified local image retires its external fallback entry. Validation still rejects overlap.

Trusted main runs write `latest.json`, individual reports under `runs/`, and retry checkpoints on branch `automation-state`. Artifacts include full before/after archive inventories. Read the run event to distinguish dispatch from schedule, and check mainApplied and pagesVerified before reporting delivered data. For a base SHA conflict, dispatch again from current main. For deployment failure, verify or retry the Pages build of the recorded commit. The writable report branch needs ordinary contents write access. No new secret is required.

Reporting prompt: Read automation-state/latest.json and the referenced Actions run. In Korean, report the event, observed collection and reuse per module, actual main additions, Pages result, failures and next scheduled window. Mark unknowns explicitly.

The crest queue is regenerated from the current season renderer. When no dated local alias image is available, the collector checks a registered Wikidata ID for a P154 logo with explicit start and end qualifiers covering the entire season. A Commons credit and license and a decodable thumbnail are required. Current or successor logos without date evidence stay held. Publication attempts a clean index patch on the current main and reruns archive integrity tests before a normal push. A concurrent edit to the same data can require the next run to recollect.

## Verified takeover baseline

Scheduled run 47496497951 investigated 24 of 24 selected players and staged one image. The archive test found player p-5ec862911e90e3392174 in both the local and external catalogs, so validation correctly stopped publication. PRs 196 and 203 were independently checked and merged. After those PRs, 5,670 of 7,764 players had local portraits and 459 of 694 managers had photos. In the requested editions 21 clubs had 32 used season records without an emblem candidate. The full service audit includes later editions as well.

The manager module can retrieve reviewed repository assets from the immutable commit listed in audit/automation/verified-manager-assets.json. It checks the recorded identity, date of birth, SHA-256 and WebP decoding before reuse. These count as reuse. Source links, credits, license details and the earlier club identity evidence are in the manifest. Check latest.json for applied counts, module errors, and observed per-route player yield. Yield measures photos staged per investigated identity.
