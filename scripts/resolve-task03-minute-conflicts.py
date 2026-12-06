#!/usr/bin/env python3
"""Resolve previously collected TASK03 minute conflicts without re-fetching providers."""
import argparse
import json
import runpy
import subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
helper = runpy.run_path(str(ROOT / "scripts/apply-player-playing-time.py"))
LEDGER = helper["LEDGER"]
RULES = {
    "laliga": ("bdf-domestic", "BDFutbol is the established club-season table source for archive La Liga appearance, start and goal totals; its Min column uses the same team and league scope."),
    "premierleague": ("tm", "Transfermarkt match-level aggregation passed full club fixture-count and goals checks, lineup coverage, exact player name and birth date, and archived appearance/start/goal totals; prefer this auditable match-level scope over a name-matched squad table."),
}
BASE = "67b396735b104584c94031176d204b86fb1d6abf"
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    ledger = helper["load"](LEDGER)
    gaps = json.loads(subprocess.check_output(["node", "scripts/read-player-playing-time-gaps.mjs"], cwd=ROOT))
    by_key = {(row["file"][:-5], row["p"]["id"]): row for row in gaps}
    proposals, targets, selected = {}, [], {}
    for held in ledger["held"]:
        edition, pid = held["edition"], held["id"]
        comp = edition.split("-")[0]
        observations = held.get("observations", {}).get("minutes", {})
        if comp not in RULES or set(observations) != {"bdf-domestic", "tm"} or "minutes" not in held["fields"]:
            continue
        row = by_key.get((edition, pid))
        if row is None or row["p"]["club"] != held["club"] or "minutes" not in row["fields"]:
            raise ValueError(f"Stale gap {edition}:{pid}")
        provider, reason = RULES[comp]
        chosen = observations[provider]
        value = chosen["value"]
        for candidate in observations.values():
            if type(candidate["value"]) is not int or candidate["value"] < 0 or not candidate["source"].startswith("https://"):
                raise ValueError(f"Invalid cached proof {edition}:{pid}")
        if row["stats"].get("appearances") is None or value > 90 * row["stats"]["appearances"]:
            raise ValueError(f"Unverified playing-time bound {edition}:{pid}")
        if provider == "bdf-domestic" and "bdfutbol.com" not in json.dumps(row["p"], ensure_ascii=False):
            raise ValueError(f"Missing existing BDFutbol identity evidence {edition}:{pid}")
        key = row["file"] + "|" + pid
        proposals.setdefault(provider, {})[key] = {
            "values": {"minutes": value}, "source": chosen["source"],
            "method": "Previously collected and verified provider observation; explicit competition-level source precedence",
            "selectionReason": reason, "competingObservations": observations,
            "observationLedger": "https://github.com/wjdduddlf112/footballarch/blob/" + BASE + "/audit/task03-player-playing-time.json",
            "archiveTotals": {k: row["stats"][k] for k in ("appearances","starts","goals") if k in row["stats"]},
        }
        targets.append({**row, "fields": ["minutes"]})
        selected[(edition,pid)] = value
    print("Selected", dict(Counter(e.split("-")[0] for e,p in selected)))
    if not selected or not args.apply:
        return
    if len(selected) != 1070:
        raise ValueError(f"Unexpected count: {len(selected)}")
    paths = sorted(p for p in (ROOT / "data").iterdir() if helper["SEASON_FILE"].fullmatch(p.name))
    originals = {p.name: p.read_text(encoding="utf-8") for p in paths}
    seasons = {file: json.loads(contents) for file, contents in originals.items()}
    players = {(file[:-5], p["id"]): p for file, season in seasons.items() for p in season.get("players", [])}
    changes, unexpected = helper["register"](targets, proposals, seasons)
    if unexpected or len(changes) != len(selected):
        raise ValueError("Unresolved cached selection")
    refs = helper["update_prior_seasons"](seasons, changes, players)
    remaining = []
    for held in ledger["held"]:
        if (held["edition"],held["id"]) not in selected:
            remaining.append(held)
            continue
        fields = [field for field in held["fields"] if field != "minutes"]
        if fields:
            entry = {**held, "fields": fields}
            entry.pop("observations", None)
            entry["reason"] = "Complete source evidence for remaining field not established"
            remaining.append(entry)
    ledger["changes"].extend(changes)
    ledger["priorReferences"].extend(refs)
    ledger["priorReferencesUpdated"] = len(ledger["priorReferences"])
    ledger["held"] = remaining
    for field in ("minutes","goalsConceded"):
        ledger["added"][field] = sum(field in change["fields"] for change in ledger["changes"])
        ledger["remaining"][field] = sum(field in held["fields"] for held in remaining)
        assert ledger["added"][field] + ledger["remaining"][field] == ledger["baselineMissing"][field]
    dirty = {row["edition"] + ".json" for row in changes + refs}
    for file in sorted(dirty):
        compact = '\n  "' not in originals[file]
        formatted = json.dumps(seasons[file], ensure_ascii=False, separators=(",", ":")) if compact else json.dumps(seasons[file], ensure_ascii=False, indent=2)
        (ROOT / "data" / file).write_text(formatted + "\n", encoding="utf-8")
    LEDGER.write_text(json.dumps(ledger, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("New values:", len(changes), "new prior references:", len(refs), "remaining:", ledger["remaining"])
    doc = ROOT / "docs/TASK03_PLAYER_PLAYING_TIME.md"
    before = doc.read_text(encoding="utf-8")
    doc.write_text(before + "\n## Second pass: provider conflicts\n\n"
        + f"Resolved {len(changes)} cached minutes conflicts (La Liga 647, Premier League 423); {len(refs)} additional prior-season references filled. "
        + f"Cumulative minutes added: {ledger['added']['minutes']}; minutes remaining: {ledger['remaining']['minutes']}; goalkeeper conceded remaining: {ledger['remaining']['goalsConceded']}. "
        + "The original table above records the first pass. BDFutbol is preferred for La Liga because it is the existing archived squad-stat source; Transfermarkt is preferred for Premier League because its complete fixture/lineup and exact name/birth-date checks establish the league scope. "
        + "All competing observations and the selection reason are retained in the cumulative ledger. Existing non-null published values are not replaced. This does not infer goalkeeper conceded or fill records without evidence.\n\n"
        + "Reproduce against the preceding first-pass revision with `python scripts/resolve-task03-minute-conflicts.py --apply`, then rebuild the player directory and run the original TASK03 verifier. The script uses the checked-in cached observations, not new network requests.\n", encoding="utf-8")

if __name__ == "__main__":
    main()
