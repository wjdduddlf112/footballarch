#!/usr/bin/env python3
"""Apply sourced player season minutes and goalkeeper conceded totals to an archive checkout."""
import argparse
import json
import re
import runpy
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOMESTIC = {"premierleague", "laliga", "seriea", "bundesliga", "ligue1"}
FIELDS = ("minutes", "goalsConceded")
SEASON_FILE = re.compile(r"(?:[a-z0-9]+-\d{4}-\d{2}|worldcup-\d{4})\.json")
LEDGER = ROOT / "audit/task03-player-playing-time.json"
norm = runpy.run_path(str(ROOT / "scripts/import-club-managers.py"))["norm"]


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def storage_key(field, domestic):
    return "league" + field[0].upper() + field[1:] if domestic else field


def register(gaps, providers, seasons):
    changes, held = [], []
    by_player = {file: {p["id"]: p for p in seasons[file]["players"]} for file in {r["file"] for r in gaps}}
    for row in gaps:
        file, before = row["file"], row["p"]
        edition = file[:-5]
        competition = file.split("-")[0]
        current = by_player[file][before["id"]]
        if current != before:
            raise ValueError(f"Gap snapshot does not match the baseline for {before['id']}")
        proofs = {name: entries[file + "|" + before["id"]] for name, entries in providers.items()
                  if file + "|" + before["id"] in entries}
        applied, conflicts, stored = {}, {}, {}
        for field in row["fields"]:
            if field not in FIELDS or field in row["stats"] or (field == "goalsConceded" and before["position"] != "GK"):
                raise ValueError(f"Invalid gap {edition} {before['id']} {field}")
            values = {entry["values"][field] for entry in proofs.values() if field in entry["values"]}
            if len(values) != 1:
                if values:
                    conflicts[field] = sorted(values)
                continue
            value = next(iter(values))
            if type(value) is not int or value < 0:
                raise ValueError(f"Invalid value {edition} {before['id']} {field}: {value}")
            applied[field] = value
            prop = storage_key(field, competition in DOMESTIC)
            if current.get(prop) is not None:
                stored[field] = current[prop]
            current[prop] = value
        provenance = {}
        for name, proof in proofs.items():
            supported = {field: value for field, value in proof["values"].items() if applied.get(field) == value}
            if supported:
                if not proof["source"].startswith("https://"):
                    raise ValueError(f"Invalid evidence for {before['id']}")
                provenance[name] = {**proof, "values": supported}
        basic = {"edition": edition, "id": before["id"], "club": current["club"]}
        if applied:
            if not isinstance(current.get("sources"), list):
                old = current.get("source") or []
                current["sources"] = [old] if isinstance(old, str) else list(old)
            current["sources"].extend(url for url in dict.fromkeys(pr["source"] for pr in provenance.values())
                                      if url not in current["sources"])
            audit = seasons[file].get("audit", {}).get(competition + "HistoricalPatch", {})
            historical_holds = {field for item in audit.get("held", []) if item["entity"].get("type") == "player" and item["entity"].get("id") == before["id"]
                                for field in item["fields"]}
            resolved = {field: applied[field] for field in applied.keys() & historical_holds}
            if resolved:
                overlay = seasons[file]["audit"].setdefault("playerStatisticsBackfill", {}).setdefault("resolvedHeld", {})
                overlay.setdefault(before["id"], {}).update(dict(sorted(resolved.items())))
            change = {**basic, "fields": applied, "provenance": provenance}
            if stored:
                change["priorStored"] = stored
            changes.append(change)
        remaining = sorted(set(row["fields"]) - applied.keys())
        if remaining:
            condition = ("provider values conflict" if conflicts else
                         "club-season table identity or archive totals could not be reconciled" if competition in DOMESTIC else
                         "complete main-stage match coverage, player identity or exact interval not proven")
            entry = {**basic, "fields": remaining, "reason": condition}
            if conflicts:
                entry["observations"] = {field: {name: {"value": p["values"][field], "source": p["source"]}
                                                for name, p in proofs.items() if field in p["values"]}
                                         for field in conflicts}
            held.append(entry)
    return changes, held


def update_prior_seasons(seasons, changes, players):
    masters = load(ROOT / "data/club-master.json")["clubs"]
    catalog = load(ROOT / "data/clubs.json")
    club_ids = defaultdict(set)
    for club, entry in masters.items():
        for name in [club, entry.get("name"), *entry["seasonIds"], *entry.get("aliases", [])]:
            if name:
                club_ids[norm(name)].add(club)
    for season_id, entry in catalog.items():
        canonical = club_ids[norm(season_id)]
        if len(canonical) == 1:
            for name in [entry.get("name"), *entry.get("aliases", [])]:
                if name:
                    club_ids[norm(name)].update(canonical)
    player_aliases = {}
    for path in sorted((ROOT / "data/players/aliases").glob("*.json")):
        player_aliases.update(load(path))

    def identity(edition, player):
        canonical = player_aliases.get(f"{edition}:{player['id']}")
        return canonical or (norm(player.get("nameOriginal") or player.get("name")), player.get("born"))

    by_identity = defaultdict(list)
    for change in changes:
        edition = change["edition"]
        player = players[edition, change["id"]]
        key = identity(edition, player)
        if isinstance(key, tuple) and not all(key):
            continue
        by_identity[key, seasons[edition + ".json"]["meta"]["season"]].append(change)

    def same_club(left, right):
        if not isinstance(left, str) or not left:
            return False
        a, b = norm(left), norm(right)
        return a == b or len(club_ids[a]) == len(club_ids[b]) == 1 and club_ids[a] == club_ids[b]

    def records(container, path):
        if isinstance(container, list):
            for index, record in enumerate(container):
                if isinstance(record, dict):
                    yield record.get("season"), record, f"{path}.{index}"
        elif isinstance(container, dict):
            for year, value in container.items():
                if isinstance(value, dict):
                    yield year, value, f"{path}.{year}"
                elif isinstance(value, list):
                    for index, record in enumerate(value):
                        if isinstance(record, dict):
                            yield year, record, f"{path}.{year}.{index}"

    references = []
    reference_paths = (
        ("threeSeasonReview", "records"), ("threeSeasonReview", "priorSeasonArchiveReferences"),
        ("threeSeasonReview", "previousSeasons"), ("threeSeasonReview", "previousDRAFTArchiveRecords"),
        ("threeSeasonAssessment", "previousTwoDomesticDraft"), ("threeSeasonAssessment", "records"),
        ("threeSeasonAudit", "seasonRecords"), ("threeSeasonAudit", "independentLeagueRecords"),
        ("evidence", "previousTwoSeasons"), ("evidence", "priorSeasons"), ("player", "previousSeasons"),
    )
    for file, season in seasons.items():
        edition = file[:-5]
        competition = file.split("-")[0]
        for player in season.get("players", []):
            key = identity(edition, player)
            for outer, inner in reference_paths:
                owner = player if outer == "player" else player.get(outer)
                if not isinstance(owner, dict):
                    continue
                for year, reference, path in records(owner.get(inner), f"{outer}.{inner}"):
                    if not isinstance(year, str) or not re.fullmatch(r"\d{4}-\d{2}", year) or year >= season["meta"]["season"]:
                        continue
                    context = "domestic" if inner in {"previousTwoDomesticDraft", "independentLeagueRecords",
                                                      "seasonRecords"} else competition
                    if reference.get("scope") in {"domestic_league", "domestic_league_only"}:
                        context = "domestic"
                    description = reference.get("league") or reference.get("competition")
                    if isinstance(description, str) and description:
                        context = {"bundesliga": "bundesliga", "laliga": "laliga", "ligue1": "ligue1", "seriea": "seriea",
                                   "premierleague": "premierleague", "englishpremierleague": "premierleague",
                                   "uefachampionsleague": "ucl", "ucl": "ucl", "uefaeuropaleague": "uel",
                                   "uefacup": "uel", "uel": "uel", "uefaconferenceleague": "uecl",
                                   "uefaeuropaconferenceleague": "uecl", "uecl": "uecl"}.get(norm(description))
                    source = reference.get("source")
                    scoped = re.search(r"\b(laliga|bundesliga|ligue1|premierleague|seriea|ucl|uel|uecl)-" + year + r"\.json",
                                       source) if isinstance(source, str) else None
                    if scoped:
                        context = scoped[1]
                    if context is None:
                        continue
                    club = reference.get("clubId") or reference.get("club")
                    candidates = [change for change in by_identity.get((key, year), ()) if same_club(club, change["club"])
                                  and (change["edition"].split("-")[0] == context or context == "domestic"
                                       and change["edition"].split("-")[0] in DOMESTIC)]
                    if len(candidates) != 1:
                        continue
                    original = candidates[0]
                    values = {}
                    for field, value in original["fields"].items():
                        # Preserve the numeric convention used by existing review records.
                        prefix = any(prop.startswith("league") and prop[6:7].isupper() for prop in reference)
                        setting = storage_key(field, prefix)
                        alternatives = ("goalsAgainst", "leagueGoalsAgainst", "keeperGoalsConceded") if field == "goalsConceded" else ()
                        if reference.get(setting) is None and all(reference.get(alias) in (None, value) for alias in alternatives):
                            reference[setting] = value
                            values[setting] = value
                    if values:
                        references.append({"edition": edition, "id": player["id"], "path": path, "season": year,
                                           "referenceEdition": original["edition"], "referenceId": original["id"],
                                           "club": original["club"], "fields": values})
    return references


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True)
    parser.add_argument("--gaps", type=Path, required=True)
    parser.add_argument("--proof", type=Path, action="append", required=True)
    parser.add_argument("--ledger", type=Path, default=LEDGER)
    args = parser.parse_args()
    base = git("rev-parse", args.base).decode().strip()
    gaps = load(args.gaps)
    proposals = {file.stem: load(file) for file in args.proof}
    paths = sorted(file for file in (ROOT / "data").iterdir() if SEASON_FILE.fullmatch(file.name))
    ledger_changed = load(args.ledger) if args.ledger.exists() else {}
    uncommitted = git("diff", "--name-only", base, "--", "data").decode().splitlines()
    previous = {row["edition"] + ".json" for key in ("changes", "priorReferences") for row in ledger_changed.get(key, [])}
    unexpected = {file for file in uncommitted if re.fullmatch(r"data/" + SEASON_FILE.pattern, file)}
    unexpected -= {"data/" + file for file in previous}
    if unexpected or previous and ledger_changed.get("baseline") != base:
        raise SystemExit("Choose a baseline checkout without changed data files before applying: " + ", ".join(sorted(unexpected)[:10]))
    originals = {path.name: (git("show", base + ":data/" + path.name).decode()
                             if path.name in previous else path.read_text(encoding="utf-8")) for path in paths}
    seasons = {file: json.loads(contents) for file, contents in originals.items()}
    players = {(file[:-5], p["id"]): p for file, season in seasons.items() for p in season.get("players", [])}
    changes, held = register(gaps, proposals, seasons)
    references = update_prior_seasons(seasons, changes, players)
    dirty = {row["edition"] + ".json" for row in changes + references}
    for file in sorted(dirty | previous):
        original = originals[file]
        compact = "\n  \"" not in original
        formatted = (json.dumps(seasons[file], ensure_ascii=False, separators=(",", ":")) if compact
                     else json.dumps(seasons[file], ensure_ascii=False, indent=2)) + "\n"
        (ROOT / "data" / file).write_text(formatted if file in dirty else original, encoding="utf-8")
    count = lambda rows: dict(Counter(field for row in rows for field in row["fields"]))
    ledger = {"baseline": base, "scope": "club and competition season; credited 90/120-minute match time; "
              "keeper goals conceded during confirmed field time; penalty shoot-outs excluded",
              "baselineMissing": count(gaps), "added": count(changes), "remaining": count(held),
              "priorReferencesUpdated": len(references), "changes": changes, "priorReferences": references, "held": held}
    assert all(count(changes).get(k, 0) + count(held).get(k, 0) == v for k, v in count(gaps).items())
    args.ledger.write_text(json.dumps(ledger, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print({key: ledger[key] for key in ("baselineMissing", "added", "remaining", "priorReferencesUpdated")})


if __name__ == "__main__":
    main()
