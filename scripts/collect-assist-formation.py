#!/usr/bin/env python3
"""Build TASK 04 evidence from cached football match datasets."""
import argparse
import csv
import gzip
import hashlib
import io
import json
import re
import runpy
import zipfile
from collections import Counter, defaultdict
from functools import cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHARED = runpy.run_path(str(ROOT / "scripts/import-club-managers.py"))
DOMESTIC = SHARED["DOMESTIC"]
CUPS = {"CL": "ucl", "EL": "uel", "UCOL": "uecl", "FIWC": "worldcup"}
TM = {"source": "https://github.com/dcaribou/transfermarkt-datasets",
      "license": "https://creativecommons.org/publicdomain/zero/1.0/"}
EUROPE_CSV = {"source": "https://github.com/amesoudi/football/blob/master/FootballEurope.csv",
              "license": "https://creativecommons.org/publicdomain/zero/1.0/",
              "method": "published WhoScored starting shape with eleven named starters, compiled in FootballEurope"}
SEASON_FILE = re.compile(r"(?:[a-z0-9]+-\d{4}-\d{2}|worldcup-\d{4})\.json")
norm = SHARED["norm"]


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


@cache
def season(edition):
    return load(ROOT / "data" / (edition + ".json"))


@cache
def manager_season(edition):
    path = ROOT / "data/managers" / (edition + ".json")
    return load(path) if path.exists() else {}


@cache
def resolve(edition):
    competition = edition.split("-")[0]
    if competition != "worldcup":
        return SHARED["team_mapping"](season(edition), season("clubs"), season("club-master"), competition)
    countries = defaultdict(set)
    for country in season(edition)["clubs"]:
        for key in ("id", "name", "nameOriginal", "nameEn"):
            if country.get(key):
                countries[norm(country[key])].add(country["id"])
    for label, code in {"southkorea": "KOR", "korearepublic": "KOR", "unitedstates": "USA",
                        "iran": "IRN", "ivorycoast": "CIV", "cotedivoire": "CIV",
                        "germany": "GER", "repofireland": "IRL", "republicofireland": "IRL"}.items():
        countries[label].add(code)
    def find(names):
        options = set().union(*(countries[norm(name)] for name in names))
        return next(iter(options)) if len(options) == 1 else None
    return find


def csv_rows(path):
    with gzip.open(path, "rt", encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def fixture_key(date, home, away, goals):
    return date, home, away, *goals


def shapes(raw):
    """Canonicalize explicit phase labels without guessing positional bands."""
    plain = re.fullmatch(r"(\d(?:-\d){1,5})(?: (?:Attacking|Defensive|offensive|flat|double 6|diamond|with sweeper))?",
                         raw.strip(), re.I)
    short = re.fullmatch(r"[1-6]{2,6}", raw.strip())
    parts = plain[1].split("-") if plain else list(raw.strip()) if short else []
    if parts and all(0 < int(value) <= 6 for value in parts) and sum(map(int, parts)) == 10:
        return "-".join(parts)
    return None


@cache
def archived_games(edition, manager=False):
    records = manager_season(edition).get("matches", []) if manager else season(edition).get("matches", [])
    index = {}
    for match in records:
        if any(match.get(flag) for flag in ("forfeit", "awardedResult", "cancelled")) or match.get("played") is False:
            continue
        if manager:
            if any(not isinstance(n, int) for n in match["score"]):
                continue
            key = fixture_key(match["date"], match["home"]["team"], match["away"]["team"], match["score"])
        else:
            score = match["homeGoals"], match["awayGoals"]
            if any(not isinstance(n, int) for n in score):
                continue
            key = fixture_key(match["date"], match["home"], match["away"], score)
        if key in index:
            index[key] = None
        else:
            index[key] = match
    return {key: row for key, row in index.items() if row is not None}


def competition_edition(competition, year):
    return (f"worldcup-{year + 1}" if competition == "worldcup"
            else f"{competition}-{year}-{(year+1)%100:02d}")


def source_fixtures(directory, editions):
    clubs = {row["club_id"]: row["name"] for row in csv_rows(directory / "clubs.csv.gz")}
    matched = defaultdict(dict)
    provider_coverage = defaultdict(Counter)
    for row in csv_rows(directory / "games.csv.gz"):
        comp = (DOMESTIC | CUPS).get(row["competition_id"])
        edition = competition_edition(comp, int(row["season"]))
        if not comp or edition not in editions:
            continue
        provider_coverage[edition]["fixtures"] += 1
        raw = [row["home_club_goals"], row["away_club_goals"]]
        if not all(number.isdecimal() for number in raw):
            continue
        score = list(map(int, raw))
        resolver = resolve(edition)
        sides = [row["home_club_id"], row["away_club_id"]]
        teams = [resolver([row[side + "_club_name"], clubs.get(sid, "")])
                 for side, sid in zip(("home", "away"), sides, strict=True)]
        if not all(teams) or teams[0] == teams[1]:
            continue
        key = fixture_key(row["date"], *teams, score)
        archive = archived_games(edition) if comp not in DOMESTIC.values() else archived_games(edition, True)
        if comp not in DOMESTIC.values() and key not in archive:
            continue
        spec = {"id": row["game_id"], "sides": sides,
                "shape": [shapes(row[f"{side}_club_formation"]) for side in ("home", "away")]}
        provider_coverage[edition]["recordedShapes"] += sum(bool(shape) for shape in spec["shape"])
        if key in matched[edition]:
            matched[edition][key] = None
        else:
            matched[edition][key] = spec
    return {e: {k: m for k, m in rows.items() if m is not None} for e, rows in matched.items()}, provider_coverage


def read_players(path):
    return {r["player_id"]: r for r in csv_rows(path)}


def objects_for_selected(directory, sides, tables_only):
    appearances = defaultdict(dict)
    for row in csv_rows(directory / "appearances.csv.gz"):
        key = row["game_id"], row["player_club_id"]
        if key not in sides:
            continue
        pid = row["player_id"]
        values = [row["goals"], row["assists"], row["minutes_played"]]
        if pid in appearances[key] or not all(v.isdecimal() for v in values):
            appearances[key][pid] = None
        else:
            appearances[key][pid] = tuple(map(int, values))
    starters = defaultdict(list)
    for row in csv_rows(directory / "game_lineups.csv.gz"):
        key = row["game_id"], row["club_id"]
        if key in sides and row["type"] == "starting_lineup":
            starters[key].append(row["player_id"])
    goals = defaultdict(list)
    events = () if tables_only else csv_rows(directory / "game_events.csv.gz")
    for row in events:
        key = row["game_id"], row["club_id"]
        if key in sides and row["type"] == "Goals" and "shootout" not in row["description"].casefold():
            goals[key].append((row["player_assist_id"], row["description"]))
    return appearances, starters, goals


def collect_tm(directory, gaps, tables_only):
    editions = {key for key in gaps if int(key.split("-")[1]) >= (2002 if key.startswith("worldcup") else 2012)}
    games, provider_coverage = source_fixtures(directory, editions)
    sides = {(game["id"], sid) for matches in games.values() for game in matches.values() for sid in game["sides"]}
    appearances, starters, goals = objects_for_selected(directory, sides, tables_only)
    players = read_players(directory / "players.csv.gz")
    return evaluate_provider(gaps, games, provider_coverage, (appearances, starters, goals), players, "transfermarkt", tables_only)


def evaluate_provider(gaps, games, provider_coverage, match_tables, players, provider, tables_only=False):
    appearances, starters, goals = match_tables
    assist_proofs, formation_proofs = {}, {}
    attempt = {}
    for edition in sorted(games, key=lambda key: (key.split("-")[1], key), reverse=True):
        fixtures = games[edition]
        comp = edition.split("-")[0]
        domestic = comp in DOMESTIC.values()
        eligible = set(manager_season(edition).get("eligibleTeams", []))
        manager_fixtures = archived_games(edition, True)
        cup_fixtures = archived_games(edition) if not domestic else {}
        standings = {row["club"]: row for row in season(edition).get("standings", [])}
        target = defaultdict(list)
        for row in gaps[edition]["gaps"]:
            target[row["club"]].append(row)
        per_club = defaultdict(dict)
        proof = attempt[edition] = Counter(provider_coverage[edition])
        for key, fixture in fixtures.items():
            for side, position in enumerate(("home", "away")):
                team, shape = key[side + 1], fixture["shape"][side]
                game_side = fixture["id"], fixture["sides"][side]
                xi = starters[game_side]
                per_club[team][key] = game_side, xi, key[side + 3]
                match = manager_fixtures.get(key)
                if (team in eligible and match and shape and len(xi) == 11 and len(set(xi)) == 11
                        and not match[position].get("formation")):
                    formation_proofs[(edition, match["id"], position)] = (shape, provider, fixture["id"])
        for team, targets in target.items():
            games_of_club = per_club[team]
            if domestic:
                record = standings.get(team)
                scores = [(v[2], key[4] if key[1] == team else key[3]) for key, v in games_of_club.items()]
                actual = (len(scores), sum(x > y for x, y in scores), sum(x == y for x, y in scores),
                          sum(x < y for x, y in scores), sum(x for x, y in scores), sum(y for x, y in scores))
                if not record or actual != tuple(record[k] for k in ("played", "wins", "draws", "losses", "goalsFor", "goalsAgainst")):
                    proof["incompleteFixtureClubs"] += 1
                    continue
            else:
                expected = {key for key in cup_fixtures if team in key[1:3]}
                if games_of_club.keys() != expected:
                    proof["incompleteFixtureClubs"] += 1
                    continue
            if not games_of_club:
                continue
            summary = defaultdict(Counter)
            disputed_players = set()
            invalid = False
            assists_scored = league_goals_scored = 0
            for (game, club), xi, team_goals in games_of_club.values():
                app = appearances[game, club]
                report = goals[game, club]
                credited = Counter(pid for pid, _ in report if pid)
                if (len(xi) != 11 or len(set(xi)) != 11 or not set(xi) <= app.keys()
                        or not 11 <= len(app) <= 17 or not all(app.values())):
                    proof["incompleteXIClubs"] += 1
                    invalid = True
                    break
                if not tables_only and (len(report) != team_goals
                        or any("assist:" in desc.casefold() and not pid for pid, desc in report)
                        or any(pid not in app for pid in credited)):
                    proof["incompleteGoalEventClubs"] += 1
                    invalid = True
                    break
                disagreements = {pid for pid, player in app.items() if not tables_only and player[1] != credited[pid]}
                if disagreements and provider == "11footy":
                    proof["mismatchedAssistFeedClubs"] += 1
                    invalid = True
                    break
                disputed_players.update(disagreements)
                league_goals_scored += team_goals
                assists_scored += sum(credited.values())
                for pid, (scored, assisted, _) in app.items():
                    summary[pid].update(appearances=1, starts=int(pid in xi), goals=scored, assists=assisted)
            if invalid or (not tables_only and league_goals_scored and not assists_scored):
                proof["incompleteAssistClubs"] += 1
                continue
            proof["verifiedAssistClubs"] += 1
            for target_row in targets:
                known = target_row["stats"]
                identity = {norm(name) for name in target_row["names"]}
                found = []
                for pid, values in summary.items():
                    bio = players.get(pid)
                    if not bio or not target_row["born"] or bio["date_of_birth"][:10] != target_row["born"]:
                        continue
                    pnames = {norm(bio["name"]), norm(f'{bio["first_name"]} {bio["last_name"]}')}
                    if identity & pnames:
                        found.append((pid, values))
                if len(found) != 1:
                    proof["identityHeldRows"] += 1
                    continue
                pid, values = found[0]
                if pid in disputed_players:
                    proof["disputedPlayerAssists"] += 1
                    continue
                if any(k in known and known[k] != values[k] for k in ("appearances", "starts", "goals")):
                    proof["conflictingStatRows"] += 1
                    continue
                if tables_only and not values["assists"]:
                    continue
                assist_proofs[(edition, target_row["id"])] = {
                    "club": team, "assists": values["assists"], "player": pid, "clubGames": len(games_of_club),
                    "totals": {field: values[field] for field in ("appearances", "starts", "goals")},
                    "method": provider, "evidenceType": "table" if tables_only else "events",
                }
        proof["formationFixturesMatched"] = sum(key in manager_fixtures for key in fixtures)
    return assist_proofs, formation_proofs, attempt


FOOTY = {"source": "https://github.com/fm-devlab/11footy-dataset/releases/tag/11footy-2026-11-10",
         "credit": "11footy", "license": "https://creativecommons.org/licenses/by-nc/4.0/",
         "changes": "Matched archive editions and ids, normalized the published starting shape and summed corroborated goal assists."}
FOOTY_CODES = {"premierleague": "Premier League", "laliga": "La Liga", "seriea": "Serie A",
               "bundesliga": "Bundesliga", "ligue1": "Ligue 1", "ucl": "Champions League",
               "uel": "Europa League", "uecl": "Conference League", "worldcup": "World Cup"}


def zip_rows(archive, table):
    with archive.open(table + ".csv") as raw:
        yield from csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline=""))


def footy_players(path):
    with zipfile.ZipFile(path) as archive:
        return {row["player_id"]: {
            "name": row["name"], "first_name": row.get("first_name", ""),
            "last_name": row.get("last_name", ""), "date_of_birth": row["birth_date"],
        } for row in zip_rows(archive, "players")}


def footy_scope(name, competition):
    # The same export contains qualifying rounds, domestic playoffs or other national tournaments.
    clean = re.sub(r"^UEFA |^FIFA ", "", name)
    return clean == FOOTY_CODES[competition]


def collect_footy(path, bios, competition, gaps, tables_only):
    coverage = defaultdict(Counter)
    matches = defaultdict(dict)
    with zipfile.ZipFile(path) as archive:
        seasons = {r["season_id"]: r["name"] for r in zip_rows(archive, "seasons") if r["status"] == "closed"}
        teams = {r["team_id"]: (r["name"], r["short_name"]) for r in zip_rows(archive, "teams")}
        for row in zip_rows(archive, "matches"):
            if not footy_scope(row["competition_name"], competition) or row["status"] not in ("played", "finished"):
                continue
            description = seasons.get(row["season_id"], "")
            if competition == "worldcup":
                year = re.search(r"\b(\d{4})\b", description)
                edition = f"worldcup-{year[1]}" if year else ""
            else:
                edition = competition + "-" + description
            if edition not in gaps:
                continue
            coverage[edition]["fixtures"] += 1
            if not row["home_goals"].isdecimal() or not row["away_goals"].isdecimal():
                continue
            sid = [row["home_team_id"], row["away_team_id"]]
            team_ids = [resolve(edition)(teams.get(i, ())) for i in sid]
            if not all(team_ids) or team_ids[0] == team_ids[1]:
                continue
            score = (int(row["home_goals"]), int(row["away_goals"]))
            key = fixture_key(row["local_date"], *team_ids, score)
            if competition not in DOMESTIC.values() and key not in archived_games(edition):
                continue
            if key in matches[edition]:
                matches[edition][key] = None
            else:
                matches[edition][key] = {"id": row["match_id"], "sides": sid, "shape": [None, None]}
        matches = {e: {k: v for k, v in rows.items() if v is not None} for e, rows in matches.items()}
        selected = {(game["id"], team): (edition, key, side, game) for edition, rows in matches.items()
                    for key, game in rows.items() for side, team in enumerate(game["sides"])}
        for row in zip_rows(archive, "match_team_sheets"):
            item = selected.get((row["match_id"], row["team_id"]))
            if item and row["starters_count"] == "11" and (shape := shapes(row["formation"])):
                edition, _, side, game = item
                game["shape"][side] = shape
                coverage[edition]["recordedShapes"] += 1
        starters = defaultdict(list)
        for row in zip_rows(archive, "match_players"):
            key = row["match_id"], row["team_id"]
            if key in selected and row["started"] == "1":
                starters[key].append(row["player_id"])
        appearances = defaultdict(dict)
        for row in zip_rows(archive, "player_match_statistics"):
            key = row["match_id"], row["team_id"]
            if key not in selected or row["appeared"] != "1":
                continue
            pid = row["player_id"]
            raw = [row["goals"], row["assists"], row["minutes_played"]]
            appearances[key][pid] = (tuple(map(int, raw)) if all(v.isdecimal() for v in raw)
                                      and pid not in appearances[key] else None)
        layers = defaultdict(lambda: defaultdict(list))
        game_ids = {game_id for game_id, _ in selected}
        events = () if tables_only else zip_rows(archive, "match_events")
        for row in events:
            if row["match_id"] in game_ids and row["kind"] in ("goal", "own_goal", "penalty_goal"):
                aid = row["related_player_id"] if row["kind"] == "goal" else ""
                layers[row["match_id"]][row["layer"]].append((row["team_id"], aid))
        goals = defaultdict(list)
        for game, sources in layers.items():
            preferred = next((sources[layer] for layer in ("correction", "summary", "play_by_play") if sources[layer]), [])
            for team, assisted in preferred:
                goals[game, team].append((assisted, ""))
    return evaluate_provider(gaps, matches, coverage, (appearances, starters, goals), bios, "11footy", tables_only)


def collect_football_europe(path, editions):
    divisions = dict(zip(("EPL", "La_Liga", "Serie_A", "Bundesliga", "Ligue_1"), DOMESTIC.values(), strict=True))
    fixtures = defaultdict(dict)
    for row in csv_rows(path):
        season_year = int(row["date"][:4]) - int(int(row["date"][5:7]) < 7)
        competition = divisions.get(row["division"])
        edition = competition_edition(competition, season_year)
        if edition not in editions:
            continue
        teams = [resolve(edition)([row[side + "Team"]]) for side in ("home", "away")]
        scores = [row[side + "GoalFT"] for side in ("home", "away")]
        if not all(teams) or not all(score.isdecimal() for score in scores):
            continue
        key = fixture_key(row["date"], *teams, map(int, scores))
        match = archived_games(edition, True).get(key)
        if match is None:
            continue
        for pos in ("home", "away"):
            squad = [name.strip() for name in row[pos + "TeamLineUp"].split(",") if name.strip()]
            shape = shapes(row[pos + "Formation"])
            if (shape and len(squad) == len(set(squad)) == 11
                    and match[pos]["team"] in manager_season(edition)["eligibleTeams"] and not match[pos].get("formation")):
                k = edition, match["id"], pos
                value = shape, "football-europe", row["id"]
                fixtures[edition][k] = value if k not in fixtures[edition] else None
    return {}, {k: v for vals in fixtures.values() for k, v in vals.items() if v}, {}


WYSCOUT = {"source": "https://doi.org/10.6084/m9.figshare.c.4415000.v2",
           "credit": "Wyscout event data published by Luca Pappalardo and Emanuele Massucco",
           "license": "https://creativecommons.org/licenses/by/4.0/",
           "paper": "https://doi.org/10.1038/s41597-019-0247-7",
           "assists": "Wyscout assist tag 301 linked to the next verified goal for the same team in the period; no shootout assists."}


def wyscout_name(raw):
    return re.sub(r"\\u([0-9A-Fa-f]{4})", lambda match: chr(int(match[1], 16)), raw or "")


def wyscout_match_tables(rows, tracked):
    goal_events, assist_events = defaultdict(list), defaultdict(list)
    for event in rows:
        game, team = event["matchId"], event["teamId"]
        if game not in tracked or event["matchPeriod"] == "P":
            continue
        tags = {tag["id"] for tag in event["tags"]}
        time = event["matchPeriod"], event["eventSec"], event["id"]
        pid = event["playerId"]
        if 301 in tags:
            assist_events[game, team].append((*time, pid))
        if 102 in tags:
            teams = tracked[game]["sides"]
            if team in teams:
                goal_events[game, teams[1 - teams.index(team)]].append((*time, None))
        elif 101 in tags and (event["eventName"] == "Shot" or event["eventName"] == "Free Kick"):
            goal_events[game, team].append((*time, pid))

    goals, credited_goals = defaultdict(list), defaultdict(Counter)
    for game, fixture in tracked.items():
        for team in fixture["sides"]:
            all_goals = sorted(goal_events[game, team])
            all_assists = sorted(assist_events[game, team])
            attributed = {}
            valid = True
            for period, timestamp, sequence, pid in all_assists:
                closest = next((index for index, (half, t, seq, scorer) in enumerate(all_goals)
                                if half == period and (timestamp, sequence) <= (t, seq)
                                and t - timestamp <= 30 and scorer is not None), None)
                if closest is None or closest in attributed:
                    valid = False
                    break
                attributed[closest] = pid
            if not valid:
                # The rejected marker cannot match an archived numeric score.
                goals[game, team] = [(None, "")] * 100
                continue
            for index, (_, _, _, pid) in enumerate(all_goals):
                goals[game, team].append((attributed.get(index), ""))
                if pid is not None:
                    credited_goals[game, team][pid] += 1
    return goals, credited_goals


def collect_wyscout(directory, gaps):
    divisions = {"France": "ligue1-2017-18", "Germany": "bundesliga-2017-18",
                 "Italy": "seriea-2017-18", "Spain": "laliga-2017-18", "World_Cup": "worldcup-2018"}
    bios = {row["wyId"]: {"name": wyscout_name(" ".join(filter(None, (row.get("firstName"),
            row.get("middleName"), row.get("lastName"))))), "first_name": wyscout_name(row.get("firstName")),
            "last_name": wyscout_name(row.get("lastName")), "date_of_birth": row.get("birthDate") or ""}
            for row in load(directory / "players.json")}
    all_teams = {row["wyId"]: tuple(wyscout_name(row[key]) for key in ("name", "officialName"))
                 for row in load(directory / "teams.json")}
    results, all_coverage = {}, {}
    with zipfile.ZipFile(directory / "matches.zip") as matches, zipfile.ZipFile(directory / "events.zip") as events:
        for region, edition in divisions.items():
            source = json.load(matches.open(f"matches_{region}.json"))
            coverage = Counter(fixtures=len(source))
            fixtures = {}
            tracked = {}
            scope = edition.split("-")[0]
            for row in source:
                if row["status"] != "Played":
                    continue
                lineup = sorted(row["teamsData"].values(), key=lambda side: side["side"] != "home")
                if [p["side"] for p in lineup] != ["home", "away"]:
                    continue
                teams = [resolve(edition)(all_teams[side["teamId"]]) for side in lineup]
                if not all(teams):
                    continue
                scores = [side["scoreET"] if row["duration"] in ("ExtraTime", "Penalties") else side["score"]
                          for side in lineup]
                key = fixture_key(row["dateutc"][:10], *teams, scores)
                if scope == "worldcup" and key not in archived_games(edition):
                    continue
                if key in fixtures:
                    raise ValueError(f"Duplicated Wyscout fixture {edition} {key}")
                fixture = {"id": row["wyId"], "sides": [side["teamId"] for side in lineup],
                           "shape": [None, None], "xi": [side["formation"] for side in lineup]}
                fixtures[key] = fixture
                tracked[row["wyId"]] = fixture
            event_rows = json.load(events.open(f"events_{region}.json"))
            goals, scored = wyscout_match_tables(event_rows, tracked)
            del event_rows
            appearances, starters = defaultdict(dict), defaultdict(list)
            for game, fixture in tracked.items():
                for team, details in zip(fixture["sides"], fixture["xi"], strict=True):
                    key = game, team
                    starters[key] = [p["playerId"] for p in details["lineup"]]
                    bench = {p["playerId"] for p in details["bench"]}
                    if not isinstance(details["substitutions"], list):
                        continue
                    used = {entry["playerIn"] for entry in details["substitutions"] or []}
                    if not used <= bench:
                        continue
                    assisted = Counter(player for player, _ in goals[key] if player is not None)
                    appearances[key] = {pid: (scored[key][pid], assisted[pid], 0)
                                        for pid in set(starters[key]) | used}
            assists, _, report = evaluate_provider(gaps, {edition: fixtures}, {edition: coverage},
                                                  (appearances, starters, goals), bios, "wyscout")
            results.update(assists)
            all_coverage.update(report)
            print(edition, len(assists), flush=True)
    return results, {}, all_coverage


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("provider", choices=("transfermarkt", "11footy", "football-europe", "wyscout"))
    parser.add_argument("--gaps", type=Path, required=True)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--players", type=Path)
    parser.add_argument("--tables-only", action="store_true", help="Stage positive totals for independent provider cross-checking.")
    parser.add_argument("--competition", choices=FOOTY_CODES)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    gaps = load(args.gaps)
    if args.provider == "transfermarkt":
        assists, formations, coverage = collect_tm(args.input, gaps, args.tables_only)
        files = sorted(args.input.glob("*.csv.gz"))
    elif args.provider == "wyscout":
        assists, formations, coverage = collect_wyscout(args.input, gaps)
        files = sorted(args.input.iterdir())
    elif args.provider == "football-europe":
        assists, formations, coverage = collect_football_europe(args.input, gaps)
        files = [args.input]
    else:
        if not args.players or not args.competition:
            parser.error("11footy requires --competition and --players")
        assists, formations, coverage = collect_footy(args.input, footy_players(args.players), args.competition, gaps, args.tables_only)
        files = [args.input, args.players]
    digests = {}
    for path in files:
        with path.open("rb") as stream:
            digests[path.name] = hashlib.file_digest(stream, "sha256").hexdigest()
    result = {"provider": args.provider, "inputSha256": digests, "coverage": coverage,
              "assists": [[*key, proof] for key, proof in sorted(assists.items())],
              "formations": [[*key, *proof] for key, proof in sorted(formations.items())] if not args.tables_only else []}
    args.output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(args.provider, args.competition or "", len(assists), len(formations), flush=True)


if __name__ == "__main__":
    main()
