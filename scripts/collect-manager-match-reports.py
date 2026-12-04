"""Collect BDFutbol match-report facts for the selected Football Archive editions."""

import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import gzip
import hashlib
import json
from pathlib import Path
import re
from threading import Lock
from time import monotonic, sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin
from urllib.request import Request, urlopen

from lxml import html

from runpy import run_path

club_import = run_path(str(Path(__file__).with_name("import-club-managers.py")))
read_json = club_import["read_json"]
write_json = club_import["write_json"]
team_mapping = club_import["team_mapping"]
date_score_key = club_import["date_score_key"]

BASE = "https://www.bdfutbol.com/en/"
COMPETITIONS = {"uel": "UEF", "uecl": "CNF"}
DAY = re.compile(r"\d{2}/\d{2}/\d{4}")
MATCH_ID = re.compile(r"/p/p\.php\?id=(\d+)$")
COACH_ID = re.compile(r"/l/l(\d+)\.html$")
CLUB_ID = re.compile(r"/e/e(\d+)\.html$")
request_lock = Lock()
next_request = 0.0


def request_html(url, cache):
    global next_request
    path = cache / (hashlib.sha256(url.encode()).hexdigest() + ".html.gz")
    if path.exists():
        return html.fromstring(gzip.decompress(path.read_bytes()))
    for attempt in range(3):
        with request_lock:
            sleep(max(0.0, next_request - monotonic()))
            next_request = monotonic() + 0.38
        try:
            request = Request(url, headers={"User-Agent": "Football Archive football history research"})
            with urlopen(request, timeout=16) as response:
                result = response.read()
            path.write_bytes(gzip.compress(result))
            return html.fromstring(result)
        except (URLError, TimeoutError) as error:
            if attempt == 2 or isinstance(error, HTTPError) and error.code not in {429, 500, 502, 503, 504}:
                raise
            interval = error.headers.get("Retry-After", "") if isinstance(error, HTTPError) else ""
            sleep(int(interval) if interval.isdecimal() else 2 ** attempt)


def extract_match_list(tree, url):
    for tr in tree.xpath("//tr[td[5]//div[contains(@class, 'resultat-gols')]]"):
        cells = tr.xpath("./td")
        if len(cells) < 7:
            continue
        date = DAY.search(cells[1].text_content())
        link = cells[1].xpath("./a/@href")
        goals = [text.strip() for text in cells[4].xpath(".//div[contains(@class,'resultat-gols')]/text()")]
        if not date or not link or len(goals) != 2 or not all(goal.isdigit() for goal in goals):
            continue
        source = urljoin(url, link[0])
        match_id = MATCH_ID.search(source)
        if not match_id:
            continue
        yield {
            "id": match_id[1], "source": source,
            "date": datetime.strptime(date[0], "%d/%m/%Y").date().isoformat(),
            "teams": [cells[i].text_content().strip() for i in (2, 6)],
            "score": [int(goal) for goal in goals],
        }


def coach_report(row, cache):
    url = row["source"]
    try:
        tree = request_html(url, cache)
    except (URLError, TimeoutError) as error:
        return {**row, "error": str(error)}
    heading = tree.xpath("//h2[normalize-space()='Managers']/parent::div")
    if len(heading) != 1:
        return {**row, "error": "report lacks the Managers section"}
    home_away = heading[0].xpath("following-sibling::div[position() <= 2]")
    if len(home_away) != 2 or any(not col.xpath("./table") for col in home_away):
        return {**row, "error": "report lacks two separately identified manager columns"}
    hero = tree.xpath("//h1//span[contains(@class,'d-none d-md-block')]")
    if len(hero) != 1:
        return {**row, "error": "report team order unavailable"}
    teams = hero[0].xpath(".//span[contains(@class,'partit-equip')]//a")
    score = [value.text_content().strip() for value in hero[0].xpath(".//span[contains(@class,'resultat-partit')]")]
    if len(teams) != 2 or [a.text_content().strip() for a in teams] != row["teams"] or score != list(map(str,row["score"])):
        return {**row, "error": "match report team order or score differs from season listing"}
    coaches = []
    for col in home_away:
        assignments = []
        for link in col.xpath(".//tr[contains(@class,'entren')]//a[contains(@href,'/l/l')]"):
            source = urljoin(url, link.get("href"))
            if match := COACH_ID.search(source):
                assignments.append({"id":match[1], "name":link.text_content().strip(), "source":source})
        coaches.append(assignments)
    return {**row, "clubIds": [CLUB_ID.search(a.get("href"))[1] if CLUB_ID.search(a.get("href")) else None for a in teams],
            "coaches": coaches}


def coach_profile(coach, cache):
    try:
        tree = request_html(coach["source"], cache)
    except (URLError, TimeoutError) as error:
        return {**coach, "error": str(error)}
    fields = {}
    for label in ("Complete name", "Date of birth", "Birth Country"):
        vals = tree.xpath("//div[normalize-space()=$label]/following-sibling::div[1]", label=label)
        if vals:
            fields[label] = " ".join(vals[0].text_content().split())
    if not fields.get("Complete name"):
        return {**coach, "error":"full name missing in profile"}
    dob = DAY.search(fields.get("Date of birth", ""))
    return {**coach, "nameOriginal":fields["Complete name"],
            "born":datetime.strptime(dob[0], "%d/%m/%Y").date().isoformat() if dob else None,
            "birthCountry":fields.get("Birth Country")}


def collect(edition, data, cache, catalog, registry, club_aliases, only_unassigned):
    competition, season = edition.split("-", 1)
    url = urljoin(BASE, f"t/t{season}a{COMPETITIONS[competition]}.html")
    archive = read_json(data / (edition + ".json"))
    scope = set(archive["evaluatedClubs"])
    resolve = team_mapping(archive, catalog, registry, competition)
    ids = {club["id"] for club in archive["clubs"]}
    canonical = {old:id_ for id_,row in registry["clubs"].items() for old in row["seasonIds"]}

    def archive_team(label):
        choices = club_aliases.get(label, [])
        exact = ids.intersection(choices)
        if len(exact) == 1:
            return next(iter(exact))
        targets = {canonical.get(id_,id_) for id_ in choices}
        equivalent = {id_ for id_ in ids if canonical.get(id_,id_) in targets}
        return next(iter(equivalent)) if len(equivalent) == 1 else resolve([label])

    key_by_match = defaultdict(list)
    for row in extract_match_list(request_html(url, cache), url):
        sides = [archive_team(name) for name in row["teams"]]
        if all(sides):
            key = date_score_key(row["date"], *sides, row["score"])
            key_by_match[key].append(row)
    pending = []
    uncovered = []
    existing_path = data / "managers" / (edition + ".json")
    existing = {row["id"]:row for row in read_json(existing_path)["matches"]} if only_unassigned and existing_path.exists() else {}
    for match in archive["matches"]:
        home, away = match["home"], match["away"]
        if (not scope.intersection([home, away]) or match.get("cancelled") or match.get("played") is False
                or match.get("forfeit") or match.get("awardedResult")):
            continue
        match_id = match.get("id") or f'{match["date"]}:{home}:{away}'
        covered = existing.get(match_id)
        if covered and all(covered[side]["team"] not in scope or covered[side]["managers"] for side in ("home","away")):
            continue
        score = [match["homeGoals"], match["awayGoals"]]
        candidates = key_by_match[date_score_key(match["date"], home, away, score)]
        if len(candidates) != 1:
            uncovered.append(match_id)
            continue
        source = candidates[0]
        sides = [archive_team(name) for name in source["teams"]]
        pending.append({**source, "archiveTeams": sides,
                        "archiveId":match_id})
    with ThreadPoolExecutor(max_workers=4) as pool:
        reports = list(pool.map(lambda row: coach_report(row, cache), pending))
    return {"seasonSource":url, "reports":reports, "unmatched":uncovered}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("editions", nargs="+")
    parser.add_argument("--aliases", type=Path, default=Path("scripts/data/bdfutbol-manager-club-aliases.json"))
    parser.add_argument("--only-unassigned",action="store_true",help="Reuse previously assigned Archive fixtures")
    parser.add_argument("--profiles", action="store_true", help="Collect profiles from completed reports")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    args.output.mkdir(parents=True, exist_ok=True)
    data = Path("data")
    catalog = read_json(data / "clubs.json")
    registry = read_json(data / "club-master.json")
    aliases = read_json(args.aliases) if args.aliases.exists() else {}
    if args.profiles:
        path = args.output / "bdfutbol-coaches.json"
        profiles = read_json(path) if path.exists() else {}
        coaches = {}
        for edition in args.editions:
            for report in read_json(args.output / (edition + ".json"))["reports"]:
                for side in report.get("coaches", []):
                    for coach in side:
                        if not profiles.get(coach["id"], {}).get("nameOriginal"):
                            coaches[coach["id"]] = coach
        with ThreadPoolExecutor(max_workers=3) as pool:
            for profile in pool.map(lambda row: coach_profile(row, args.cache), coaches.values()):
                profiles[profile["id"]] = profile
        write_json(path, profiles)
        print(len(profiles), "coach profiles,", sum("error" in p for p in profiles.values()), "held", flush=True)
        return
    for edition in args.editions:
        verified = collect(edition, data, args.cache, catalog, registry, aliases, args.only_unassigned)
        write_json(args.output / (edition + ".json"), verified)
        successful = sum("coaches" in row for row in verified["reports"])
        print(edition, successful, "match reports,", len(verified["unmatched"]), "unmatched fixtures,",
              len(verified["reports"]) - successful, "report errors", flush=True)


if __name__ == "__main__":
    main()
