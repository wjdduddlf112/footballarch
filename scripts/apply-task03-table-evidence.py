#!/usr/bin/env python3
"""Apply verified individual club-season table evidence from a checked-in cache."""
import argparse
import json
import runpy
import subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
helper = runpy.run_path(str(ROOT / "scripts/apply-player-playing-time.py"))
LEDGER = helper["LEDGER"]
CACHE = ROOT / "audit/task03-table-evidence.json"

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    ledger = helper["load"](LEDGER)
    gaps = json.loads(subprocess.check_output(["node", "scripts/read-player-playing-time-gaps.mjs"], cwd=ROOT))
    by_key = {(row["file"][:-5], row["p"]["id"]): row for row in gaps}
    held_map = {(row["edition"],row["id"]): row for row in ledger["held"]}
    proposals, targets, selected = {}, [], {}
    for proof in helper["load"](CACHE):
        key = (proof["edition"],proof["id"])
        held = held_map.get(key)
        values = proof["values"]
        if not held or not set(values).issubset(held["fields"]):
            if all(any(c["edition"] == key[0] and c["id"] == key[1] and c["fields"].get(f) == v for c in ledger["changes"]) for f,v in values.items()):
                continue
            raise ValueError(f"Untracked cache entry {key}")
        row = by_key[key]
        if row["p"]["club"] != proof["club"] or row["p"].get("nameOriginal") != proof["name"] or not set(values).issubset(row["fields"]):
            raise ValueError(f"Identity or gap mismatch {key}")
        for field,value in proof["totals"].items():
            if row["stats"].get(field) != value:
                raise ValueError(f"Archive total mismatch {key}: {field} {row['stats'].get(field)} != {value}")
        if "minutes" in values and not 0 <= values["minutes"] <= 90 * proof["totals"]["appearances"]:
            raise ValueError(f"Invalid minutes {key}")
        if "goalsConceded" in values and row["p"]["position"] != "GK":
            raise ValueError(f"Invalid keeper {key}")
        proposals.setdefault(proof["provider"], {})[row["file"] + "|" + proof["id"]] = {k:v for k,v in proof.items() if k not in ("edition","id","club","provider")}
        targets.append({**row, "fields": sorted(values)})
        selected[key] = set(values)
    print("Selected fields:", dict(Counter(f for fs in selected.values() for f in fs)))
    if not selected or not args.apply:
        return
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
        fields = [field for field in held["fields"] if field not in selected.get((held["edition"],held["id"]),set())]
        if fields:
            remaining.append({**held,"fields":fields})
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
    doc.write_text(doc.read_text(encoding="utf-8") + "\n## Third pass: direct player tables\n\n"
        + f"Added {sum('minutes' in c['fields'] for c in changes)} minutes and {sum('goalsConceded' in c['fields'] for c in changes)} individual goalkeeper GA values; updated {len(refs)} additional references. "
        + f"Remaining: {ledger['remaining']}. The checked-in cache records original URLs, matching appearance/start/goal or minute totals, and source methods. No team-total GA inference. "
        + "Reproduce with python scripts/apply-task03-table-evidence.py --apply.\n", encoding="utf-8")

if __name__ == "__main__":
    main()
