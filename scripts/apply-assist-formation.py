#!/usr/bin/env python3
"""Publish verified TASK 04 backfills and an edition-by-edition restart ledger."""
import argparse
import json
import re
import runpy
import subprocess
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
COMMON = runpy.run_path(str(ROOT / "scripts/collect-assist-formation.py"))
DOMESTIC = set(COMMON["DOMESTIC"].values())
CUPS = {"ucl", "uel", "uecl"}
LEDGER = ROOT / "audit/task04-assists-formations.json"
ID_PATTERN = COMMON["SEASON_FILE"]
SOURCES = {
    "transfermarkt": {**COMMON["TM"], "credit": "Transfermarkt match reports, compiled by dcaribou",
                      "assists": "Transfermarkt-assigned assists attached to goal events, with the same total in the player appearance export for each appearance."},
    "11footy": {**COMMON["FOOTY"],
                "assists": "11footy direct assists linked to a goal (excluding penalty and own-goal events), matching the player match statistics and the complete club fixture set."},
    "wyscout": COMMON["WYSCOUT"],
    "football-europe": {**COMMON["EUROPE_CSV"], "credit": "FootballEurope by Alex Mesoudi, using WhoScored match records"},
}
for provider in ("transfermarkt", "11footy"):
    SOURCES[provider + "-table"] = {**SOURCES[provider],
        "assists": "Positive published match-statistic totals with complete club fixtures and matching appearances; accepted only when 11footy and Transfermarkt independently agree."}
LABEL = {"transfermarkt": "Transfermarkt", "11footy": "11footy", "wyscout": "Wyscout",
         "transfermarkt-table": "Transfermarkt", "11footy-table": "11footy"}
def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def flatten(supplied):
    assists, shapes = defaultdict(dict), defaultdict(dict)
    inputs = []
    numeric = defaultdict(dict)
    for path in supplied:
        evidence = read(path)
        for ed, pid, proof in evidence["assists"]:
            if proof.get("evidenceType") == "table":
                numeric[ed, pid][proof["method"]] = proof
            else:
                assists[ed, pid][proof["method"]] = proof
        for ed, mid, side, value, method, source_id in evidence["formations"]:
            shapes[ed, mid, side][method] = {"formation": value, "match": source_id}
        inputs.append({"name": path.name, "provider": evidence.get("provider", "transfermarkt"),
                       "inputSha256": evidence.get("inputSha256", {}), "coverage": evidence["coverage"]})
    for key, sources in numeric.items():
        if set(sources) == {"transfermarkt", "11footy"}:
            the_values = {(row["club"], row["assists"]) for row in sources.values()}
            if len(the_values) == 1 and all(row["assists"] > 0 for row in sources.values()):
                assists[key].update({provider + "-table": row for provider, row in sources.items()})
    return assists, shapes, inputs


def count_missing_formations(manager_file):
    if not manager_file:
        return 0, 0
    scope = set(manager_file.get("eligibleTeams", []))
    sides = [match[side] for match in manager_file.get("matches", []) for side in ("home", "away")
             if match[side]["team"] in scope]
    return len(sides), sum(not side.get("formation") for side in sides)


def preserve_format(path, value, before):
    compact = '\n  "' not in before
    if compact:
        content = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    else:
        content = json.dumps(value, ensure_ascii=False, indent=2)
    path.write_text(content + "\n", encoding="utf-8")


def apply_assists(edition, season, gaps, evidence, changes, held):
    scope = edition.split("-")[0]
    players = {player["id"]: player for player in season.get("players", [])}
    for gap in gaps:
        player = players[gap["id"]]
        proofs = evidence.get((edition, gap["id"]))
        if not proofs:
            continue
        if player["club"] != gap["club"] or "assists" in gap["stats"]:
            raise ValueError(f"Invalid assist baseline for {edition} {gap['id']}")
        if not all(proof["club"] == player["club"] for proof in proofs.values()):
            raise ValueError(f"Invalid assist scope for {edition} {gap['id']}")
        values = {item["assists"] for item in proofs.values()}
        place = "leagueAssists" if scope in DOMESTIC else "assists"
        old = player.get(place)
        review = player.get("threeSeasonReview")
        records = review.get("records", {}) if isinstance(review, dict) else {}
        current_review = records.get(season["meta"]["season"]) if scope == "ligue1" and isinstance(records, dict) else None
        review_old = current_review.get("assists") if isinstance(current_review, dict) else None
        if len(values) != 1 or any(type(previous) is int and previous >= 0 and previous not in values
                                   for previous in (old, review_old)):
            held.append({"edition": edition, "id": gap["id"], "field": "assists",
                         "reason": "Provider totals disagree or conflict with an archived numeric value",
                         "observations": {provider: p["assists"] for provider, p in proofs.items()},
                         **({"previouslyStored": old} if old is not None else {})})
            continue
        value = values.pop()
        if type(value) is not int or value < 0:
            raise ValueError(f"Invalid assists count {edition} {gap['id']}")
        player[place] = value
        if not isinstance(player.get("sources"), list):
            source = player.get("source") or []
            player["sources"] = [source] if isinstance(source, str) else list(source)
        for method in proofs:
            source = SOURCES[method]["source"]
            if source not in player["sources"]:
                player["sources"].append(source)
        primary = next(iter(proofs))
        metadata = {}
        if scope in DOMESTIC:
            player["leagueAssistProvider"] = LABEL[primary]
            player["leagueAssistSource"] = SOURCES[primary]["source"]
            metadata.update(leagueAssistProvider=player["leagueAssistProvider"], leagueAssistSource=player["leagueAssistSource"])
        if isinstance(current_review, dict) and review_old is None:
            current_review["assists"] = value
            metadata["currentReview"] = True
        if scope == "uecl" and (historical := season.get("audit", {}).get("ueclHistoricalPatch")):
            registered = {}
            for method in proofs:
                source_id = "task04-" + method
                registered[source_id] = {"provider": LABEL[method], "url": SOURCES[method]["source"],
                                         "scope": SOURCES[method]["assists"]}
            historical["sources"].update(registered)
            historical["fieldSources"].setdefault("player:" + gap["id"], {})["/assists"] = list(registered)
            metadata["ueclSources"] = registered
        overlay = scope in CUPS
        if overlay:
            if not player.get("assistsProvider"):
                player["assistsProvider"] = " / ".join(dict.fromkeys(LABEL[method] for method in proofs))
            target = season.setdefault("audit", {}).setdefault("playerStatisticsBackfill", {}).setdefault("resolvedHeld", {})
            target.setdefault(gap["id"], {})["assists"] = value
        changes.append({"edition": edition, "id": gap["id"], "club": gap["club"], "fields": {"assists": value},
                        "provenance": {m: {**p, "source": SOURCES[m]["source"], "values": {"assists": value}}
                                       for m, p in proofs.items()},
                        **metadata, **({"prev": old} if old is not None else {}),
                        **({"assistsProvider": player["assistsProvider"], "overlay": overlay} if overlay else {})})


def apply_formations(edition, data, evidence, changes, held):
    scope = set(data.get("eligibleTeams", []))
    for match in data.get("matches", []):
        for side in ("home", "away"):
            record = match[side]
            proofs = evidence.get((edition, match["id"], side))
            if record["team"] not in scope or record.get("formation") or not proofs:
                continue
            formations = {proof["formation"] for proof in proofs.values()}
            if len(formations) != 1:
                held.append({"edition": edition, "id": match["id"], "side": side, "field": "formation",
                             "reason": "Published starting shapes differ", "observations": proofs})
                continue
            shape = formations.pop()
            if COMMON["shapes"](shape) != shape:
                raise ValueError(f"Invalid published shape {shape}")
            primary = next(iter(proofs))
            record.update(formation=shape, formationSource=SOURCES[primary]["source"],
                          formationSourceId=proofs[primary]["match"])
            changes.append({"edition": edition, "id": match["id"], "side": side, "team": record["team"],
                            "date": match["date"], "score": match["score"], "formation": shape,
                            "source": primary, "provenance": proofs})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gaps", type=Path, required=True)
    parser.add_argument("--proof", type=Path, required=True, action="append")
    parser.add_argument("--ledger", type=Path, default=LEDGER,
                        help="Use a new ledger path for a follow-up batch on a later baseline.")
    args = parser.parse_args()
    base = git("rev-parse", "HEAD").decode().strip()
    previous = read(args.ledger) if args.ledger.exists() else {}
    if previous and previous["baseline"] != base:
        raise SystemExit("Use the original baseline to reproduce this ledger")
    allowed = {"data/" + row["edition"] + ".json" for row in previous.get("assistsChanges", [])}
    allowed.update("data/managers/" + row["edition"] + ".json" for row in previous.get("formationChanges", []))
    changed = {name for name in git("diff", "--name-only", base, "--", "data").decode().splitlines()
               if ID_PATTERN.fullmatch(Path(name).name)}
    if changed - allowed:
        raise SystemExit("Archive season files changed outside this batch: " + ", ".join(sorted(changed - allowed)[:10]))

    gaps = read(args.gaps)
    proposed_assists, proposed_shapes, inputs = flatten(args.proof)
    assist_changes, formation_changes, held, progress = [], [], [], {}

    def apply_file(file, action):
        path = ROOT / file
        if not path.exists():
            return
        original = git("show", base + ":" + file).decode() if file in allowed else path.read_text(encoding="utf-8")
        data = json.loads(original)
        action(data)
        if data != json.loads(original):
            preserve_format(path, data, original)
        elif file in allowed:
            path.write_text(original, encoding="utf-8")

    for edition, detail in gaps.items():
        player_start = len(assist_changes)
        formation_start = len(formation_changes)
        missing_before = len(detail["gaps"])
        apply_file("data/" + edition + ".json",
                   lambda data: apply_assists(edition, data, detail["gaps"], proposed_assists, assist_changes, held))
        total, missing_shapes = 0, 0

        def with_formations(data):
            nonlocal total, missing_shapes
            total, missing_shapes = count_missing_formations(data)
            apply_formations(edition, data, proposed_shapes, formation_changes, held)

        apply_file("data/managers/" + edition + ".json", with_formations)
        progress[edition] = {
            "assists": {"total": detail["total"], "missingBefore": missing_before,
                        "added": len(assist_changes) - player_start,
                        "missing": missing_before - (len(assist_changes) - player_start)},
            "startingFormation": {"total": total, "missingBefore": missing_shapes,
                                  "added": len(formation_changes) - formation_start,
                                  "missing": missing_shapes - (len(formation_changes) - formation_start)},
        }
    totals = {label: {k: sum(row[label][k] for row in progress.values())
                      for k in ("total", "missingBefore", "added", "missing")}
              for label in ("assists", "startingFormation")}
    result = {"baseline": base, "sources": SOURCES, "totals": totals, "progress": progress, "inputs": inputs,
              "assistsChanges": assist_changes, "formationChanges": formation_changes, "conflicts": held}
    args.ledger.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(totals)


if __name__ == "__main__":
    main()
