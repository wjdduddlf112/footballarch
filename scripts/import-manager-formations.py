"""Fill missing starting formations from ESPN's public match reports."""

import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
from runpy import run_path
from threading import Lock
from time import monotonic, sleep
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

helpers = run_path(str(Path(__file__).with_name("import-club-managers.py")))
read_json, write_json, norm, date_score_key = (
    helpers[name] for name in ("read_json","write_json","norm","date_score_key")
)
DATA = Path("data")
ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer/"
LEAGUES = {"worldcup":"fifa.world","uel":"uefa.europa","uecl":"uefa.europa.conf"}
MATCH_URL = "https://www.espn.com/soccer/match/_/gameId/"
lock = Lock()
next_call = 0.0
CLUB_SHORT_LABELS = {"hapoelbeer":"hapoel-beer-sheva","fccologne":"koln","zalgirisvilnius":"zalgiris"}
NAME_ALIASES = {
    "unitedstates":"USA","usa":"USA","southkorea":"KOR","korearepublic":"KOR","northkorea":"PRK",
    "ivorycoast":"CIV","cotedivoire":"CIV","bosniaandherzegovina":"BIH","bosniaherzegovina":"BIH",
    "serbiaandmontenegro":"SCG","trinidadandtobago":"TRI","iriran":"IRN","iran":"IRN",
    "republicofireland":"IRL","czechrepublic":"CZE","czechia":"CZE","netherlands":"NED"
}


def cached(endpoint, cache, league):
    global next_call
    filename = endpoint.replace("?", "-").replace("=", "-") + ".json"
    path = cache / (filename if league == "fifa.world" else league+"-"+filename)
    if not path.exists():
        for attempt in range(3):
            with lock:
                sleep(max(0.0,next_call-monotonic()))
                next_call = monotonic() + 0.18
            try:
                with urlopen(Request(ESPN + league + "/" + endpoint,headers={"User-Agent":"Football Archive historical match research"}),
                             timeout=18) as reply:
                    path.write_bytes(reply.read())
                break
            except (URLError, TimeoutError) as error:
                if attempt == 2 or isinstance(error, HTTPError) and error.code not in {429,500,502,503,504}:
                    return {}
                retry = error.headers.get("Retry-After", "") if isinstance(error, HTTPError) else ""
                sleep(int(retry) if retry.isdecimal() else 2 ** attempt)
    return read_json(path)


def fixture_key(competition, resolve_team, year):
    teams = {}
    for side in competition.get("competitors", []):
        raw = side["team"]
        name = resolve_team(raw)
        score = str(side.get("score", ""))
        if not name or not score.isdigit() or name in teams:
            return None
        teams[name] = int(score)
    if len(teams) != 2 or not competition.get("status",{}).get("type",{}).get("completed"):
        return None
    date = competition["date"][:10]
    if year == "2014":
        # World Cup fixtures use venue dates. The 21:00 kick-off in Recife
        # occurred the following UTC day; June/July Brazil has no summer time.
        tz = timezone(timedelta(hours=-3))
        date = datetime.fromisoformat(competition["date"]).astimezone(tz).date().isoformat()
    return date_score_key(date, *teams.keys(), list(teams.values()))


def formations_for(edition, cache, resolve_team):
    international = edition["competition"] == "worldcup"
    scope = set(edition["eligibleTeams"])
    league = LEAGUES[edition["competition"]]
    eligible = lambda side: international or side["team"] in scope
    matches = [row for row in edition["matches"] if row.get("resultTreatment") != "administrative_result"
               and any(eligible(row[side]) and not row[side].get("formation") for side in ("home","away"))]
    year = str(edition["season"])
    dates = sorted({row["date"].replace("-","") for row in matches})
    with ThreadPoolExecutor(max_workers=5) as pool:
        boards = list(pool.map(lambda day: cached("scoreboard?dates="+day,cache,league),dates))
    reports = defaultdict(set)
    for board in boards:
        for event in board.get("events", []):
            for competition in event["competitions"]:
                if key := fixture_key(competition,resolve_team,year):
                    reports[key].add(event["id"])
    pending, held = [], []
    for row in matches:
        key = date_score_key(row["date"], row["home"]["team"], row["away"]["team"], row["score"])
        ids = reports.get(key,set())
        if len(ids) == 1:
            pending.append((row,next(iter(ids)),key))
        else:
            held.append({"match":row["id"],"reason":"ESPN fixture date, two teams and score do not resolve uniquely",
                         "candidates":sorted(ids)})
    with ThreadPoolExecutor(max_workers=5) as pool:
        details = list(pool.map(lambda item: cached("summary?event="+item[1],cache,league),pending))
    for (row,id_,key), detail in zip(pending,details,strict=True):
        header = detail.get("header",{})
        events = header.get("competitions",[])
        if str(header.get("id")) != id_ or len(events) != 1 or fixture_key(events[0],resolve_team,year) != key:
            held.append({"match":row["id"],"reason":"ESPN match report did not reconcile","source":MATCH_URL + id_})
            continue
        by_country = {}
        for roster in detail.get("rosters",[]):
            team = roster["team"]
            team_id = resolve_team(team)
            if not team_id:
                continue
            if team_id in by_country:
                raise ValueError(f"Duplicate lineup for {team_id} in ESPN match {id_}")
            by_country[team_id] = roster.get("formation","")
        for side in ("home","away"):
            result = row[side]
            if not eligible(result):
                continue
            formation = by_country.get(result["team"],"")
            if re.fullmatch(r"\d(?:-\d){2,4}",formation or "") and sum(map(int,formation.split("-"))) == 10:
                if not result.get("formation"):
                    result.update(formation=formation,formationSource=MATCH_URL + id_)
            elif not result.get("formation"):
                held.append({"match":row["id"],"team":result["team"],
                             "reason":"ESPN match report does not record a starting formation","source":MATCH_URL + id_})
    return held


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache",type=Path)
    parser.add_argument("audit",type=Path)
    parser.add_argument("editions",nargs="+",help="World Cup years or uel-/uecl- season IDs")
    args = parser.parse_args()
    args.cache.mkdir(parents=True,exist_ok=True)
    country = {norm(name):id_ for id_,row in read_json(DATA/"countries.json").items() for name in row["names"]}
    country.update(NAME_ALIASES)
    audit = read_json(args.audit) if args.audit.exists() else {}
    catalog, registry = (read_json(DATA/file) for file in ("clubs.json","club-master.json"))
    for token in args.editions:
        key = "worldcup-"+token if token.isdigit() else token
        comp = key.split("-",1)[0]
        if comp not in LEAGUES:
            raise ValueError(f"Outside manager foundation scope: {key}")
        path = DATA/"managers"/(key+".json")
        edition = read_json(path)
        if comp == "worldcup":
            def resolve(team):
                return country.get(norm(team.get("displayName") or team.get("name"))) or team.get("abbreviation")
        else:
            archive = read_json(DATA/(key+".json"))
            lookup = helpers["team_mapping"](archive,catalog,registry,comp)

            club_ids = {row["id"] for row in archive["clubs"]}

            def resolve(team):
                labels = [team.get("displayName"),team.get("shortDisplayName"),team.get("name")]
                candidates = {CLUB_SHORT_LABELS.get(norm(label)) for label in labels} & club_ids
                return next(iter(candidates)) if len(candidates) == 1 else lookup(labels)
        held = formations_for(edition,args.cache,resolve)
        added = sum(row[side].get("formationSource","").startswith(MATCH_URL)
                    for row in edition["matches"] for side in ("home","away"))
        audit[key] = {"newFormations":added,"holds":held}
        if added:
            write_json(path,edition,compact=True)
        print(key,added,"sourced starting formations,",len(held),"holds",flush=True)
    write_json(args.audit,audit)


if __name__ == "__main__":
    main()
