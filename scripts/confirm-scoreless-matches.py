"""Record an empty goals list for played scoreless matches with a result source."""

from pathlib import Path
import json
import runpy

scorers = runpy.run_path(str(Path(__file__).with_name("build-scorers.py")))
out = scorers["OUT"]
index_path = out / "index.json"
index = json.loads(index_path.read_text())
added = {}
for edition, row in index.items():
    if not row["unconfirmed"] or edition.endswith("-2026-27"):
        continue
    path = out / (edition + ".json")
    existing = json.loads(path.read_text()) if path.exists() else {}
    matches = scorers["season"](edition)["matches"]
    before = len(existing)
    for match in matches:
        key = scorers["key_for"](match)
        source = match.get("sourceUrl") or match.get("source")
        if (key in existing or match.get("played") is False or match.get("cancelled") or
                match.get("homeGoals") != 0 or match.get("awayGoals") != 0 or
                not isinstance(source,str) or not source.startswith("https://")):
            continue
        existing[key] = {"source":source,"verification":"scoreless_final_result","goals":[]}
    if before != len(existing):
        path.write_text(json.dumps(existing,ensure_ascii=False,separators=(",",":")) + "\n")
        row.update(covered=len(existing),unconfirmed=len(matches)-len(existing))
        added[edition] = len(existing)-before
index_path.write_text(json.dumps(index,indent=2) + "\n")
print(json.dumps({"scorelessMatches":sum(added.values()),"editions":added},indent=2))
