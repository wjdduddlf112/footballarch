"""Build attributed match-event supplements without modifying season JSON."""
import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "scorers"
FJELSTUL = "https://github.com/jfjelstul/worldcup"
OPENFOOTBALL = "https://github.com/openfootball/worldcup.json/blob/master/2026/worldcup.json"


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def season(key):
    return json.loads((ROOT / "data" / (key + ".json")).read_text())


def key_for(row):
    return "|".join([row["date"], row["home"], row["away"]])


def aligned(goals, match):
    count = Counter(goal["team"] for goal in goals)
    return all(count[match[side]] == match[side + "Goals"] for side in ("home", "away"))


def worldcup(matches_path, goals_path, output):
    codes = {"DEU":"GER", "CHE":"SUI", "HRV":"CRO", "NLD":"NED", "SAU":"KSA",
             "CRI":"CRC", "PRT":"POR", "DNK":"DEN", "URY":"URU", "GRC":"GRE",
              "ZAF":"RSA", "DZA":"ALG", "CIV":"CIV", "CZE":"CZE",
             "AGO":"ANG", "TGO":"TOG", "TUN":"TUN", "IRN":"IRN", "SRB":"SRB", "BIH":"BIH",
             "HND":"HON", "CMR":"CMR", "TTO":"TRI", "SLV":"SLV", "SVK":"SVK",
             "ARE":"UAE", "CHL":"CHI", "PRY":"PAR", "ROU":"ROU", "KOR":"KOR",
             "CHN":"CHN", "BGR":"BUL", "AUS":"AUS", "SWE":"SWE", "ESP":"ESP"}
    goals_by_match = defaultdict(list)
    for row in read_csv(goals_path):
        name = " ".join(filter(None, (part if part != "not applicable" else "" for part in (row["given_name"], row["family_name"]))))
        label = row["minute_label"].translate(str.maketrans("", "", "'’′"))
        goals_by_match[row["match_id"]].append({
            "name": name, "minute": label, "team": codes.get(row["team_code"], row["team_code"]),
            "ownGoal": row["own_goal"] == "1", "penalty": row["penalty"] == "1",
        })
    source = {(row["match_date"], codes.get(row["home_team_code"], row["home_team_code"]),
               codes.get(row["away_team_code"], row["away_team_code"])): row for row in read_csv(matches_path)}
    for year in range(2002, 2023, 4):
        name = f"worldcup-{year}"
        result = {}
        for match in season(name)["matches"]:
            row = source.get((match["date"], match["home"], match["away"]))
            if row is None:
                row = source.get((match["date"], match["away"], match["home"]))
            if row is None:
                continue
            goals = goals_by_match[row["match_id"]]
            if aligned(goals, match):
                result[key_for(match)] = {"source": FJELSTUL, "goals": goals}
        output[name] = result


def worldcup_2026(path, output):
    name = "worldcup-2026"
    archive = season(name)
    teams = {row["name"]:row["id"] for row in archive["clubs"]}
    teams["Bosnia & Herzegovina"] = "BIH"
    teams["USA"] = "USA"
    matches = {(m["date"], m["home"], m["away"]):m for m in archive["matches"]}
    result = {}
    for row in json.loads(Path(path).read_text())["matches"]:
        home, away = (teams.get(row[side]) for side in ("team1", "team2"))
        match = matches.get((row["date"], home, away)) or matches.get((row["date"], away, home))
        if match is None or "score" not in row:
            continue
        goals = [
            {"name":goal["name"], "minute":str(goal["minute"]), "team":team,
             "penalty":bool(goal.get("penalty")), "ownGoal":bool(goal.get("owngoal"))}
            for side, team in (("goals1", home), ("goals2", away)) for goal in row.get(side, [])
        ]
        goals.sort(key=lambda goal: tuple(map(int, goal["minute"].split("+"))))
        if aligned(goals, match):
            result[key_for(match)] = {"source": OPENFOOTBALL, "goals": goals}
    output[name] = result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("matches", help="Fjelstul matches.csv")
    parser.add_argument("goals", help="Fjelstul goals.csv")
    parser.add_argument("worldcup_2026", help="OpenFootball 2026/worldcup.json")
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True)
    output = {}
    worldcup(args.matches, args.goals, output)
    worldcup_2026(args.worldcup_2026, output)
    summary = {}
    for path in sorted(ROOT.joinpath("data").glob("*.json")):
        if not path.name.startswith(("worldcup-", "ucl-", "uecl-", "uel-")):
            continue
        name = path.stem
        tournament = season(name)
        if "matches" not in tournament:
            continue
        matches = {key_for(row):row for row in tournament["matches"]}
        out = OUT / path.name
        records = output.get(name) if name in output else json.loads(out.read_text()) if out.exists() else {}
        assert all(key in matches and aligned(entry["goals"], matches[key]) for key, entry in records.items()), name
        if name in output:
            out.write_text(json.dumps(records, ensure_ascii=False, separators=(",", ":")) + "\n")
        summary[name] = {"covered":len(records), "unconfirmed":len(matches) - len(records)}
    (OUT / "index.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
