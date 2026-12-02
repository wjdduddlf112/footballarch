"""Import match-level club managers and validate fixtures against Football Archive."""

import argparse
from collections import Counter, defaultdict
import csv
import gzip
import hashlib
import json
from pathlib import Path
import re
import unicodedata

DOMESTIC = {"GB1": "premierleague", "ES1": "laliga", "IT1": "seriea",
            "L1": "bundesliga", "FR1": "ligue1"}
EUROPE = {"CL": "ucl", "CLQ": "ucl", "EL": "uel", "ELQ": "uel",
          "UCOL": "uecl", "ECLQ": "uecl"}
SEASON_FILES = re.compile(r"^(premierleague|laliga|seriea|bundesliga|ligue1|ucl|uel|uecl)-(\d{4}-\d{2})\.json$")
CLUB_ALIASES = {
    "celtadevigo": "celta", "rcdespanyolbarcelona": "espanyol",
    "deportivodelacoruna": "deportivo", "associazionesportivaroma": "roma",
    "societasportivalaziospa": "lazio", "delfinopescara1936": "pescara",
    "stadereims": "reims", "estactroyes": "troyes", "thononeviangrandgenevefc": "evian",
    "1fussballclubheidenheim1846": "heidenheim", "borussiamonchengladbach": "gladbach",
    "1fcunionberlin": "unionberlin", "tsg1899hoffenheim": "hoffenheim",
    "svwerderbremen": "werder-bremen", "vflbochum": "bochum", "vflwolfsburg": "wolfsburg",
    "ussalernitana1919": "salernitana", "uslivorno1915": "livorno", "pisasportingclub": "pisa",
    "1fcnuremberg": "nurnberg", "arminiabielefeld": "bielefeld", "smcaen": "caen", "gfcajaccio": "gazelec",
}
PL_ALIASES = {
    "brighton": "brighton", "charlton": "charlton", "leeds": "leeds", "leicester": "leicester",
    "manunited": "manutd", "mancity": "mancity", "newcastle": "newcastle",
    "nottinghamforest": "nottingham-forest", "nottmforest": "nottingham-forest",
    "qpr": "qpr", "sheffieldutd": "sheffield-united", "sheffieldweds": "sheffield-wednesday",
    "stoke": "stoke", "swansea": "swansea", "tottenham": "tottenham", "westbrom": "westbrom",
    "westham": "westham", "wigan": "wigan", "wolves": "wolves",
}
TRANSFERMARKT_SOURCE = {
    "url": "https://github.com/dcaribou/transfermarkt-datasets",
    "credit": "Transfermarkt match reports, compiled by dcaribou",
    "license": "https://creativecommons.org/publicdomain/zero/1.0/",
    "changes": "Selected verified archive fixtures, normalized team labels, and extracted coach assignments.",
}


def read_json(path):
    return json.loads(path.read_text())


def write_json(path, payload, compact=False):
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=None if compact else 2,
                               separators=(",", ":") if compact else None) + "\n")


def norm(value):
    return "".join(char for char in unicodedata.normalize("NFKD", (value or "").casefold()) if char.isalnum())


def club_keys(value):
    if not value:
        return set()
    result = {norm(value)}
    result.add(norm(re.sub(r"\b(?:FC|CF|AFC|AC|AS|FK|SK|SC|SAD|Calcio|Football Club)\b", " ", value,
                           flags=re.IGNORECASE)))
    return result - {""}


def date_score_key(date, home, away, score):
    return date, tuple(sorted(((home, score[0]), (away, score[1]))))


def team_mapping(source, catalog, registry, competition):
    aliases = defaultdict(set)
    masters = registry["clubs"]
    same = {old: row for row in masters.values() for old in row["seasonIds"]}
    available = {row["club"] for row in source.get("standings", [])}
    clubs = {club["id"]: club for club in source["clubs"]}
    if available:
        for club_id in available:
            clubs.setdefault(club_id, {"id": club_id})
    for club_id, club in clubs.items():
        if available and club_id not in available:
            continue
        extra = catalog.get(club_id, {})
        canonical = same.get(club_id, {})
        labels = [club_id, club.get("name"), club.get("nameOriginal"), extra.get("name"),
                  canonical.get("name"), *extra.get("aliases", []), *canonical.get("aliases", [])]
        for label in labels:
            for key in club_keys(label):
                aliases[key].add(club_id)
    for name, stable in (CLUB_ALIASES | (PL_ALIASES if competition == "premierleague" else {})).items():
        canonical = same.get(stable, {})
        matching = set(canonical.get("seasonIds", [stable])) & set(clubs)
        if len(matching) == 1:
            aliases[name].update(matching)

    def resolve(labels):
        exact = set().union(*(aliases[norm(label)] for label in labels))
        if len(exact) == 1:
            return next(iter(exact))
        if len(exact) > 1:
            return None
        additional = set().union(*(aliases[key] for label in labels for key in club_keys(label)))
        return next(iter(additional)) if len(additional) == 1 else None

    return resolve


def from_transfermarkt(directory):
    with gzip.open(directory / "clubs.csv.gz", "rt", encoding="utf-8", newline="") as file:
        clubs = {row["club_id"]: row for row in csv.DictReader(file)}
    files = defaultdict(list)
    with gzip.open(directory / "games.csv.gz", "rt", encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            id_ = row["competition_id"]
            competition = DOMESTIC.get(id_) or EUROPE.get(id_)
            if not competition or not row["home_club_goals"].isdigit() or not row["away_club_goals"].isdigit():
                continue
            clubs_by_side = [clubs.get(row[f"{side}_club_id"], {}) for side in ("home", "away")]
            labels = [[row[f"{side}_club_name"], club.get("name", "")]
                      for side, club in zip(("home", "away"), clubs_by_side, strict=True)]
            files[competition, int(row["season"])].append({
                "date": row["date"], "teams": labels,
                "score": [int(row["home_club_goals"]), int(row["away_club_goals"])],
                "names": [row["home_club_manager_name"], row["away_club_manager_name"]],
                "formation": [row["home_club_formation"], row["away_club_formation"]],
                "sourceId": row["game_id"]
            })
    return files


def reconciled_fixtures(historical, number):
    result = {}
    for entry in historical:
        if entry.get("played") is False or entry.get("cancelled") or not isinstance(entry.get("homeGoals"), int):
            continue
        key = date_score_key(entry["date"], entry["home"], entry["away"],
                             [entry["homeGoals"], entry["awayGoals"]])
        if key in result:
            raise ValueError(f"Ambiguous archive fixture {number} {key}")
        result[key] = entry
    return result


def final_record(matches, team):
    outcomes = Counter()
    gf = ga = 0
    for match in matches:
        home, away = match["teamIds"]
        if team not in (home, away):
            continue
        i = 0 if team == home else 1
        scored, conceded = match["score"][i], match["score"][1-i]
        gf += scored
        ga += conceded
        outcomes[(scored > conceded) - (scored < conceded)] += 1
    return sum(outcomes.values()), outcomes[1], outcomes[0], outcomes[-1], gf, ga


def manager_candidate_name(value):
    value = " ".join(value.split())
    return value if value and value.lower() not in {"-", "n/a", "unknown", "without manager"} else ""


def import_clubs(data, tm):
    master_file = data / "manager-master.json"
    master = read_json(master_file)
    catalog = read_json(data / "clubs.json")
    registry = read_json(data / "club-master.json")
    tm_rows = from_transfermarkt(tm)
    results = {}
    records = {}
    sightings = defaultdict(set)
    lookup = defaultdict(set)
    for id_, value in master.items():
        if value.get("identityStatus") == "team_context_required":
            lookup[value["identityKey"]].add(id_)
        else:
            for name in [value["nameOriginal"], *value.get("aliases", [])]:
                lookup[norm(name)].add(id_)

    for path in sorted(data.iterdir()):
        if not (match := SEASON_FILES.fullmatch(path.name)) or (year := int(match[2][:4])) not in range(1999, 2026):
            continue
        competition, season = match.groups()
        key = path.stem
        archive = read_json(path)
        domestic = competition in DOMESTIC.values()
        candidates = set(row["club"] for row in archive.get("qualifiers", [])) if domestic else set(archive["evaluatedClubs"])
        result = results[key] = {"eligibleTeams": len(candidates), "matches": 0}
        source_rows = tm_rows.get((competition, year))
        credit = TRANSFERMARKT_SOURCE
        if not source_rows:
            continue
        resolve = team_mapping(archive, catalog, registry, competition)
        mapped = {}
        for entry in source_rows:
            teams = tuple(resolve(team) for team in entry["teams"])
            if not all(teams) or teams[0] == teams[1]:
                continue
            fixture = date_score_key(entry["date"], *teams, entry["score"])
            if fixture in mapped:
                # A fixture sometimes occurs in both qualifying and main-cup exports.
                if any(entry[k] != mapped[fixture][k] for k in ("names", "score")):
                    raise ValueError(f"Conflicting external fixture {key} {fixture}")
                continue
            mapped[fixture] = {**entry, "teamIds": teams}
        if domestic:
            by_team = {row["club"]: row for row in archive["standings"]}
            safe = {team for team in candidates if team in by_team and
                    final_record(mapped.values(), team) == tuple(by_team[team][field] for field in
                       ("played", "wins", "draws", "losses", "goalsFor", "goalsAgainst"))}
            expected = sum(by_team[team]["played"] for team in candidates if team in by_team)
            result["fullyMatchedTeams"] = len(safe)
            result["expectedTeamMatches"] = expected
            eligible_fixtures = {fixture for fixture, entry in mapped.items() if safe.intersection(entry["teamIds"])}
        else:
            reference = reconciled_fixtures(archive["matches"], key)
            eligible_fixtures = {fixture for fixture, entry in reference.items() if candidates.intersection((entry["home"], entry["away"]))}
            safe = candidates
            result["expectedMatches"] = len(eligible_fixtures)
        fixtures = []
        for fixture in sorted(eligible_fixtures & mapped.keys()):
            selected = mapped[fixture]
            if domestic:
                home, away = selected["teamIds"]
                score = selected["score"]
                raw = None
                match_id = f"{selected['date']}:{home}:{away}"
            else:
                raw = reference[fixture]
                home, away = raw["home"], raw["away"]
                score = [raw["homeGoals"], raw["awayGoals"]]
                match_id = raw.get("id") or f"{raw['date']}:{home}:{away}"
            sides = []
            for team in (home, away):
                i = selected["teamIds"].index(team)
                person = manager_candidate_name(selected["names"][i]) if team in safe else ""
                side = {"team": team, "name": person}
                if person:
                    sightings[norm(person)].add((selected["date"], team))
                if person and (formation := selected["formation"][i]):
                    side["formation"] = formation
                sides.append(side)
            if not any(side["name"] for side in sides):
                continue
            row = {"id": match_id, "date": selected["date"], "home": sides[0], "away": sides[1],
                   "score": score, "sourceMatchId": selected["sourceId"]}
            if raw:
                if raw.get("extraTime"):
                    row["extraTime"] = True
                if penalties := raw.get("penaltyShootout"):
                    row["penalties"] = penalties if isinstance(penalties, list) else [penalties["home"], penalties["away"]]
            fixtures.append(row)
        result["matches"] = len(fixtures)
        if fixtures:
            records[key] = {"competition": competition, "season": season, "teamType": "club",
                            "eligibleTeams": sorted(candidates), "matches": fixtures, "evaluations": [], "source": credit}
            if not domestic:
                records[key]["expectedMatches"] = len(eligible_fixtures)

    # Matching full source names are useful when the results do not put a coach
    # in two different roles on the same day. Mononyms retain separate team IDs.
    conflicts = {}
    for name, items in sightings.items():
        by_date = defaultdict(set)
        for date, team in items:
            by_date[date].add(team)
        for date, teams in by_date.items():
            if len(teams) > 1:
                conflicts[name, date] = sorted(teams)
    for edition in records.values():
        for match in edition["matches"]:
            for side in ("home", "away"):
                team = match[side]
                name = team.pop("name")
                team["managers"] = []
                if not name:
                    continue
                key = norm(name)
                if (key, match["date"]) in conflicts:
                    continue
                matches = lookup[key]
                if (len(name.split()) == 1 and len(matches) != 1) or len(matches) > 1:
                    key += "|" + team["team"]
                    matches = lookup[key]
                manager_id = next(iter(matches)) if len(matches) == 1 else "m-club-" + hashlib.sha256(key.encode()).hexdigest()[:16]
                person = master.setdefault(manager_id, {
                    "nameOriginal": name, "nameKo": None, "born": None, "nationalities": [], "aliases": [],
                    "playerId": None, "portrait": None, "sources": [],
                    "identityStatus": "source_name" if "|" not in key else "team_context_required",
                    "identityKey": key
                })
                if edition["source"]["url"] not in person["sources"]:
                    person["sources"].append(edition["source"]["url"])
                lookup[key].add(manager_id)
                team["managers"].append(manager_id)
    write_json(master_file, dict(sorted(master.items())))
    for key, edition in records.items():
        write_json(data / "managers" / (key + ".json"), edition, compact=True)
    report = {"transfermarktGamesSha256": hashlib.sha256((tm / "games.csv.gz").read_bytes()).hexdigest(),
              "clubEditions": results, "heldManagerConflicts": [{"nameKey": name, "date": date, "teams": teams}
                                    for (name, date), teams in sorted(conflicts.items())]}
    write_json(Path("audit/manager-club-coverage-2-1-0.json"), report)
    print(len(records), "club editions;", sum(len(value["matches"]) for value in records.values()), "fixtures;",
          len(master), "manager identities across club and World Cup records")


if __name__ == "__main__":
    argument_parser = argparse.ArgumentParser(description=__doc__)
    argument_parser.add_argument("transfermarkt", type=Path)
    arguments = argument_parser.parse_args()
    import_clubs(Path("data"), arguments.transfermarkt)
