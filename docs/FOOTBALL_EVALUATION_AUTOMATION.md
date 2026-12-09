# Football Archive: no-paid-AI evaluation MVP

This branch does not use ChatGPT Work, Codex, or an OpenAI API key. It is intentionally read-only for production data: diagnostics, historical source comparison and provisional evidence scores are not final independent evaluations. Existing ratings are not model inputs. No grades, Best XI, manager records, World data, or review/approval flags are written.

## GitHub Actions / command line

Select **Football evaluation diagnostics** in Actions after the workflow becomes available on the default branch; set competition ID and start/end seasons. Reports are downloadable artifacts (7-day retention). The workflow also runs on relevant pull requests. Public standard runners have included/free compute subject to GitHub policies; private repositories have plan limits.

```sh
node scripts/football-evaluation.mjs --self-test
node scripts/football-evaluation-batch.mjs laliga 2012-13 2014-15 evaluation-output
python3 scripts/football-bdfutbol-audit.py --self-test
python3 scripts/football-bdfutbol-audit.py laliga 2012-13 > bdfutbol-audit.json
```

Batch runs use separate processes and report files per season. Existing output directories with files are not overwritten. Use a new directory for a new run. BDFutbol is currently a La Liga-only adapter for stored source URL pointers. It limits requests, caches repeated URLs in a run, delays requests, flags unmatched aliases and errors, and does not bypass restrictions. It does not prove DOB identity, roster completeness, primary position, or qualitative performance. Live HTML parsing still needs integration verification.

## Optional local AI

Install Node 22+ and Ollama, download a suitable local model and run Ollama locally with cloud functions disabled (OLLAMA_NO_CLOUD=1); choose the exact installed model name from `ollama list`. No cloud API calls are made by the script. Local hardware requirements depend on the model. Prepare source packets with actual season-specific excerpts obtained from independent sources. Example shape (placeholders; not evidence):

```json
{
  "competition": "laliga",
  "season": "2012-13",
  "players": {
    "ACTUAL_PLAYER_ID": {
      "2012-13": [
        {"season":"2012-13","url":"https://example.com/source","text":"Actual relevant source excerpt"}
      ]
    }
  }
}
```

```sh
node scripts/football-local-evidence.mjs laliga 2012-13 packets.json LOCAL_MODEL:TAG evidence.json
node scripts/football-evaluation.mjs laliga 2012-13 evidence.json > diagnostic.json
```

Each player-season has a separate inference call and is checkpointed to disk. Model output requires source IDs and literal quotes found in the supplied packets; this is not independent proof of factual or interpretive correctness. Unsupported criteria remain missing. The scoring engine uses 60/30/10 across seasons and 30/25/20/15/10 across criteria. Complete evidence is required for an aggregate score, and the entire position cohort is required for provisional rank. No automatic tier boundary has been approved. A tier cannot be inferred from a percentile or a raw score without calibration. Existing historical archive statistics are diagnostic only and never passed to the local model as established facts. Source packets are not automatically collected by the local AI module; that is the next missing integration.

## Explicitly out of scope for this MVP

- Automatic creation of ChatGPT consumer chats (no supported integration established).
- Fully automatic independent source discovery and qualitative evaluation, candidate completeness and formation, manager evaluation, final tiers, Best XI, automated patch/merge/deploy.
- World Cup files (single-tournament format needs separate rules).
- Production data modification or approval.

A report with held items is not an evaluation-complete result. No production changes may be inferred from it. Use a separate reviewed patch workflow for eventual modification.
