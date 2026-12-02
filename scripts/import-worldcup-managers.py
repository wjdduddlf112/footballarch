"""Join Fjelstul's documented World Cup coaching appearances to Archive matches."""

import argparse
from collections import defaultdict
import csv
import json
from pathlib import Path

COUNTRY_CODES = {
    "AGO": "ANG", "CHE": "SUI", "CHL": "CHI", "CRI": "CRC", "DEU": "GER",
    "DNK": "DEN", "DZA": "ALG", "GRC": "GRE", "HND": "HON", "HRV": "CRO",
    "NLD": "NED", "PRT": "POR", "PRY": "PAR", "SAU": "KSA", "TGO": "TOG",
    "TTO": "TRI", "URY": "URU", "ZAF": "RSA",
}
ATTRIBUTION = "© 2023 Joshua C. Fjelstul, Ph.D."
LICENSE = "https://creativecommons.org/licenses/by-sa/4.0/"


def csv_rows(directory, name):
    with (directory / f"{name}.csv").open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def read_json(path):
    return json.loads(path.read_text())


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def country(code):
    return COUNTRY_CODES.get(code, code)


def import_managers(source, data, years):
    revision = (source / "commit").read_text().strip()
    if len(revision) != 40 or not all(char in "0123456789abcdef" for char in revision):
        raise ValueError("An immutable Fjelstul revision is required")
    citation = f"https://github.com/jfjelstul/worldcup/tree/{revision}/data-csv"
    master_path = data / "manager-master.json"
    master = read_json(master_path) if master_path.exists() else {}
    people = {row["manager_id"]: row for row in csv_rows(source, "managers")}
    fixtures = {row["match_id"]: row for row in csv_rows(source, "matches")}
    assignments = defaultdict(list)
    for row in csv_rows(source, "manager_appearances"):
        assignments[row["match_id"], country(row["team_code"])].append(row["manager_id"])
    output = data / "managers"
    output.mkdir(exist_ok=True)
    for year in years:
        edition = read_json(data / f"worldcup-{year}.json")
        ids = set()
        matches = []
        for game in edition["matches"]:
            match_id = game.get("sourceMatchId") or game["matchId"]
            original = fixtures[match_id]
            home, away = (game[key] for key in ("home", "away"))
            home_goals, away_goals = (game[key] for key in ("homeGoals", "awayGoals"))
            expected = (original["match_date"], country(original["home_team_code"]),
                        country(original["away_team_code"]), int(original["home_team_score"]),
                        int(original["away_team_score"]))
            actual = (game["date"], home, away, home_goals, away_goals)
            reversed_fixture = (expected[0], expected[2], expected[1], expected[4], expected[3])
            if actual not in (expected, reversed_fixture) or match_id in ids:
                raise ValueError(f"World Cup fixture mismatch {match_id}: {actual} vs {expected}")
            ids.add(match_id)
            sides = []
            for side, team in (("home", home), ("away", away)):
                assigned = assignments[match_id, team]
                if not assigned or len(set(assigned)) != len(assigned):
                    raise ValueError(f"Invalid manager appearances for {match_id} {team}")
                managers = []
                for source_id in assigned:
                    person = people[source_id]
                    manager_id = "m-fjelstul-" + source_id.removeprefix("M-")
                    name = " ".join(part for part in (person["given_name"], person["family_name"])
                                    if part and part != "not applicable")
                    master.setdefault(manager_id, {
                        "nameOriginal": name,
                        "nameKo": None,
                        "born": None,
                        "nationalities": [person["country_name"]],
                        "aliases": [],
                        "playerId": None,
                        "portrait": None,
                        "sources": [citation.replace("/tree/", "/blob/") + "/managers.csv"],
                        "identifiers": {"fjelstul": source_id}
                    })
                    managers.append(manager_id)
                team_data = {"team": team, "managers": managers}
                if formation := game.get(side + "Formation"):
                    team_data["formation"] = formation
                sides.append(team_data)
            match = {"id": match_id, "date": game["date"], "home": sides[0], "away": sides[1],
                     "score": [home_goals, away_goals]}
            if game.get("extraTime"):
                match["extraTime"] = True
            if penalties := game.get("penaltyShootout"):
                match["penalties"] = [penalties["home"], penalties["away"]]
            matches.append(match)
        summary = {"competition": "worldcup", "season": str(year),
                   "teamType": "national", "eligibleTeams": edition["evaluatedClubs"],
                   "matches": matches, "evaluations": [],
                   "source": {"url": citation, "credit": ATTRIBUTION, "license": LICENSE,
                              "changes": "Selected archive editions and joined coaching appearances to verified scores."}}
        write_json(output / f"worldcup-{year}.json", summary)
        print(f"{year}: {len(matches)} verified fixtures")
    write_json(master_path, dict(sorted(master.items())))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Directory of pinned Fjelstul CSVs and 'commit' file")
    parser.add_argument("years", nargs="+", type=int)
    args = parser.parse_args()
    import_managers(args.source, Path("data"), args.years)
