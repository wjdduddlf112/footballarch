#!/usr/bin/env python3
"""Create evidenced minutes/conceded proposals, without changing archive records."""
import argparse
import csv
import gzip
import hashlib
import json
import re
import runpy
import time
from collections import Counter, defaultdict
from functools import cache
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urljoin
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
DOMESTIC = {"laliga": ("", "First Division"), "premierleague": ("eng", "Premier League"),
            "seriea": ("ita", "Serie A")}
TM_COMPETITIONS = {"GB1": "premierleague", "ES1": "laliga", "IT1": "seriea",
                   "CL": "ucl", "EL": "uel"}
BDF = "https://www.bdfutbol.com/en/t/"
TM = "https://github.com/dcaribou/transfermarkt-datasets"
AGENT = "FootballArchiveResearch/1.0 (https://github.com/wjdduddlf112/footballarch)"
SHARED = runpy.run_path(str(ROOT / "scripts/import-club-managers.py"))
norm = SHARED["norm"]
date_score_key = SHARED["date_score_key"]


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


@cache
def edition(file):
    return read(ROOT / "data" / file)


@cache
def resolve_team(file):
    return SHARED["team_mapping"](edition(file), edition("clubs.json"),
                                  edition("club-master.json"), file.split("-")[0])


def rows_by_club(gaps):
    grouped = defaultdict(list)
    for row in gaps:
        grouped[row["file"], row["p"]["club"]].append(row)
    return grouped


def label(element):
    return " ".join(element.text_content().split())


def names(person):
    return [person[field] for field in ("name", "nameOriginal", "originalName") if person.get(field)]


def name_match(short, full):
    key = norm(short)
    if not key:
        return 0
    if key == norm(full):
        return 2
    words = [norm(word) for word in re.split(r"[\s.()/-]+", full) if norm(word)]
    if len(key) >= 3 and any("".join(words[start:end]) == key for start in range(len(words))
                            for end in range(start + 1, len(words) + 1)):
        return 1
    return 0


def known_totals_match(known, values, fields):
    return all(field not in known or known[field] == values[field] for field in fields)


def bdf_path(directory, url):
    return directory / (hashlib.sha256(url.encode()).hexdigest() + ".html")


def cite(match, source, values, method, **details):
    return (match["file"] + "|" + match["p"]["id"],
            {"values": values, "source": source, "method": method, **details})


def collect_bdf(gaps, directory, fetch, competitions):
    from lxml import html

    directory.mkdir(parents=True, exist_ok=True)
    rate_limited = False

    def page(url):
        nonlocal rate_limited
        destination = bdf_path(directory, url)
        compressed = destination.with_suffix(".html.gz")
        if not destination.exists() and not compressed.exists() and fetch and not rate_limited:
            try:
                with urlopen(Request(url, headers={"User-Agent": AGENT}), timeout=22) as response:
                    payload = response.read()
                partial = compressed.with_suffix(".tmp")
                partial.write_bytes(gzip.compress(payload))
                partial.replace(compressed)
                print("Cached", url, flush=True)
            except HTTPError as error:
                print(f"{error.code} {url}", flush=True)
                rate_limited = error.code in (401, 403, 429)
            except OSError as error:
                print(f"{url} {error}", flush=True)
            time.sleep(1.2)
        if destination.exists():
            return html.parse(str(destination))
        if compressed.exists():
            with gzip.open(compressed, "rb") as stream:
                return html.parse(stream)
        return None

    @cache
    def club_links(file):
        competition, season = file[:-5].split("-", 1)
        prefix, league = DOMESTIC[competition]
        document = page(BDF + "t" + prefix + season + ".html")
        if document is None or document.xpath("//title/text()") != [f"Classification {league} {season} | BDFutbol"]:
            return {}
        links = defaultdict(set)
        for link in document.xpath('//table[@id="classific"]//a[@href]'):
            href = link.get("href").rsplit("/", 1)[-1]
            team = resolve_team(file)([label(link)])
            if team and re.fullmatch(r"t" + season + r"\d+\.html", href):
                links[team].add(BDF + href + "?t=lista")
        return links

    def table(file, team, url):
        competition, season = file[:-5].split("-", 1)
        document = page(url)
        if document is None:
            return []
        titles = document.xpath("//title/text()")
        suffix = f" {season} {DOMESTIC[competition][1]} | BDFutbol"
        if len(titles) != 1 or not titles[0].startswith("Squad of ") or not titles[0].endswith(suffix):
            return []
        if resolve_team(file)([titles[0][len("Squad of "):-len(suffix)]]) != team:
            return []
        tables = document.xpath('//table[.//th[@data-colid="ge"] and .//th[@data-colid="min"]]')
        if len(tables) != 1:
            return []
        headings = tables[0].xpath('.//th/@data-colid')
        result = []
        for tr in tables[0].xpath(".//tr[td]"):
            cells = tr.xpath("./td")
            if len(cells) != len(headings):
                continue
            record = dict(zip(headings, cells, strict=True))
            field_ids = {"appearances": "pj", "starts": "pt", "goals": "g",
                         "minutes": "min", "goalsConceded": "ge"}
            raw = {field: label(record[key]) for field, key in field_ids.items()}
            if not all(value.isdecimal() for value in raw.values()):
                continue
            values = {field: int(value) for field, value in raw.items()}
            if not (0 <= values["starts"] <= values["appearances"] <= 38
                    and 0 <= values["minutes"] <= 90 * values["appearances"]):
                continue
            player_links = record["nom"].xpath(".//a[@href]")
            if len(player_links) != 1:
                continue
            player = player_links[0]
            result.append((label(player), urljoin(url, player.get("href")), label(record["pos"]), values))
        return result

    proposals = {}
    for (file, team), targets in sorted(rows_by_club(gaps).items()):
        competition, season = file[:-5].split("-", 1)
        if competition not in competitions:
            continue
        linked = {BDF + match + "?t=lista" for row in targets for match in
                  re.findall(r"https://www\.bdfutbol\.com/(?:[a-z]+/)?t/(t" + season + r"\d+\.html)",
                             json.dumps(row["p"]))}
        urls = linked if linked else club_links(file).get(team, set())
        tables = [(url, table(file, team, url)) for url in sorted(urls)]
        tables = [(url, squad) for url, squad in tables if squad]
        if len(tables) != 1:
            continue
        url, squad = tables[0]
        roster = [p for p in edition(file)["players"] if p["club"] == team]
        for row in targets:
            person = row["p"]
            known = row["stats"]
            possible = []
            for short, profile, position, stats in squad:
                if (position == "1") != (person["position"] == "GK"):
                    continue
                linked_identity = profile.rsplit("/", 1)[-1] in re.findall(
                    r"https://www\.bdfutbol\.com/(?:[a-z]+/)?j/(j\d+\.html)", json.dumps(person))
                strength = 3 if linked_identity else max(name_match(short, name) for name in names(person))
                if not strength or not known_totals_match(known, stats, ("appearances", "starts", "goals")):
                    continue
                if strength == 1 and sum(any(name_match(short, name) for name in names(p)) for p in roster) != 1:
                    continue
                if (strength == 1 and "appearances" not in known and "starts" not in known):
                    continue
                possible.append((strength, short, profile, stats))
            if not possible:
                continue
            best = max(entry[0] for entry in possible)
            selected = [entry for entry in possible if entry[0] == best]
            if len(selected) != 1:
                continue
            _, short, profile, stats = selected[0]
            values = {field: stats[field] for field in row["fields"]}
            if competition == "seriea" and "goalsConceded" in values:
                # This already sourced legacy value corroborates the provider goalkeeper column.
                if person.get("leagueGoalsAgainst") != values["goalsConceded"]:
                    values.pop("goalsConceded")
            if values:
                key, proof = cite(row, url, values, "club-season league table; identity and archived totals matched",
                                  providerPlayer=profile, providerName=short,
                                  providerTotals={k: stats[k] for k in ("appearances", "starts", "goals")},
                                  tableColumns={k: "Min" if k == "minutes" else "GC" for k in values})
                proposals[key] = proof
    return proposals


def csv_rows(directory, table):
    with gzip.open(directory / (table + ".csv.gz"), "rt", encoding="utf-8", newline="") as stream:
        yield from csv.DictReader(stream)


def collect_transfermarkt(gaps, directory):
    targets = rows_by_club(gaps)
    files = {file for file, _ in targets if int(file.split("-")[1]) >= 2012
             and file.split("-")[0] in TM_COMPETITIONS.values()}
    archive_matches = {}
    for file in files:
        cup = file.split("-")[0] in {"ucl", "uel", "uecl"}
        if not cup:
            continue
        archive_matches[file] = {date_score_key(m["date"], m["home"], m["away"],
                                                [m["homeGoals"], m["awayGoals"]]): m
                                 for m in edition(file).get("matches", [])
                                 if m.get("played", True) and not m.get("cancelled")
                                 and isinstance(m.get("homeGoals"), int) and isinstance(m.get("awayGoals"), int)}
    clubs = {row["club_id"]: row["name"] for row in csv_rows(directory, "clubs")}
    fixtures = defaultdict(dict)
    for row in csv_rows(directory, "games"):
        competition = TM_COMPETITIONS.get(row["competition_id"])
        year = int(row["season"])
        file = f"{competition}-{year}-{(year+1)%100:02d}.json"
        if file not in files:
            continue
        codes = [row[s + "_club_id"] for s in ("home", "away")]
        teams = [resolve_team(file)([row[s + "_club_name"], clubs.get(code, "")])
                 for s, code in zip(("home", "away"), codes, strict=True)]
        raw_score = [row[s + "_club_goals"] for s in ("home", "away")]
        if not all(teams) or teams[0] == teams[1] or not all(score.isdecimal() for score in raw_score):
            continue
        scores = list(map(int, raw_score))
        key = date_score_key(row["date"], *teams, scores)
        if file in archive_matches and key not in archive_matches[file]:
            continue
        archived = archive_matches.get(file, {}).get(key, {})
        if archived.get("forfeit") or archived.get("awardedResult"):
            continue
        duration = 120 if archived.get("extraTime") else 90
        for side, team in enumerate(teams):
            if (file, team) not in targets:
                continue
            game = (row["game_id"], codes[side], scores[side], scores[1-side], codes[1-side], duration)
            if key in fixtures[file, team]:
                # A duplicate fixture makes these data incomplete for the entire club.
                fixtures[file, team][key] = None
            else:
                fixtures[file, team][key] = game

    matched = {}
    selected = set()
    for (file, team), games in fixtures.items():
        if not games or not all(games.values()):
            continue
        if file in archive_matches:
            expected = {key for key in archive_matches[file] if team in dict(key[1])}
            if games.keys() != expected:
                continue
        else:
            standings = [x for x in edition(file)["standings"] if x["club"] == team]
            if len(standings) != 1:
                continue
            expected = tuple(standings[0][key] for key in ("played", "goalsFor", "goalsAgainst"))
            actual = (len(games), sum(g[2] for g in games.values()), sum(g[3] for g in games.values()))
            if expected != actual:
                continue
        matched[file, team] = list(games.values())
        selected.update((game, club) for game, club, *_ in games.values())
    players = {r["player_id"]: r for r in csv_rows(directory, "players")}
    appearances = defaultdict(dict)
    for row in csv_rows(directory, "appearances"):
        side = row["game_id"], row["player_club_id"]
        if side not in selected:
            continue
        pid = row["player_id"]
        numbers = [row[key] for key in ("goals", "minutes_played", "red_cards")]
        appearances[side][pid] = (tuple(map(int, numbers))
                                  if all(n.isdecimal() for n in numbers) and pid not in appearances[side]
                                  else None)
    lineups = defaultdict(dict)
    for row in csv_rows(directory, "game_lineups"):
        side = row["game_id"], row["club_id"]
        if side in selected:
            lineups[side][row["player_id"]] = row["type"], row["position"]
    games_of_interest = {game for game, _ in selected}
    events = defaultdict(list)
    for row in csv_rows(directory, "game_events"):
        if row["game_id"] in games_of_interest:
            events[row["game_id"]].append(row)

    proposals = {}
    for group, games in matched.items():
        totals = defaultdict(Counter)
        invalid_keeper = set()
        for game, club, scored, conceded, opponent, duration in games:
            apps, lineup = appearances[game, club], lineups[game, club]
            starters = {pid for pid, (role, _) in lineup.items() if role == "starting_lineup"}
            if not (len(starters) == 11 and 11 <= len(apps) <= 17 and starters <= apps.keys() <= lineup.keys()
                    and all(record and record[1] <= duration for record in apps.values())):
                break
            keeper_data = keeper_goals(apps, lineup, events[game], club, opponent, scored, conceded, duration)
            for pid, (goals, minutes, _) in apps.items():
                totals[pid].update(appearances=1, starts=int(pid in starters), goals=goals, minutes=minutes)
                if keeper_data is not None and pid in keeper_data:
                    totals[pid]["goalsConceded"] += keeper_data[pid]
                else:
                    invalid_keeper.add(pid)
        else:
            for row in targets[group]:
                person = row["p"]
                identity = {norm(name) for name in names(person)}
                candidates = []
                for pid, totals_for_player in totals.items():
                    bio = players.get(pid)
                    if not bio:
                        continue
                    aliases = {norm(bio["name"]), norm((bio["first_name"] or "") + " " + (bio["last_name"] or ""))}
                    if identity & aliases and person.get("born") and bio["date_of_birth"][:10] == person["born"]:
                        candidates.append((pid, totals_for_player))
                if len(candidates) != 1:
                    continue
                pid, stat = candidates[0]
                if not known_totals_match(row["stats"], stat, ("appearances", "starts", "goals")):
                    continue
                values = {field: stat[field] for field in row["fields"]
                          if field != "goalsConceded" or pid not in invalid_keeper}
                if values:
                    key, proof = cite(row, TM, values, "whole club fixture set reconciled; per-match credited minutes"
                                      " and confirmed keeper assignment of score-reconciled goals where available",
                                      license="https://creativecommons.org/publicdomain/zero/1.0/",
                                      providerPlayer=players[pid]["url"], providerMatches=sorted(g[0] for g in games),
                                      providerTotals={k: stat[k] for k in ("appearances", "starts", "goals")})
                    proposals[key] = proof
    print(f"Transfermarkt club fixture sets: {len(matched)}")
    return proposals


def keeper_goals(apps, lineup, games, club, opponent, scored, conceded, duration):
    """Accept goal minutes only when exactly one recognized keeper covers the whole match."""
    keepers = {pid for pid in apps if lineup[pid][1] == "Goalkeeper"}
    starting = [pid for pid in keepers if lineup[pid][0] == "starting_lineup"]
    if len(starting) != 1 or any(apps[pid][2] for pid in keepers):
        return None
    substitutions = []
    own_goal = False
    goals = {club: [], opponent: []}
    for event in games:
        pid, incoming = event["player_id"], event["player_in_id"]
        kind = event["type"]
        if kind == "Cards" and pid in keepers and "red card" in event["description"].casefold():
            return None
        sides = event["club_id"]
        if kind != "Goals" and not (kind == "Substitutions" and (pid in keepers or incoming in keepers)):
            continue
        if not event["minute"].isdecimal() or sides not in goals:
            return None
        minute = int(event["minute"])
        if minute < 1:
            return None
        if kind == "Goals":
            if "shootout" in event["description"].casefold():
                continue
            own_goal |= bool(re.search(r"own[- ]goal", event["description"], re.I))
            goals[sides].append(min(minute, duration))
        elif sides == club:
            if minute > duration or pid not in keepers or incoming not in keepers:
                return None
            substitutions.append((minute, pid, incoming))
    if (substitutions and own_goal) or [len(goals[side]) for side in (club, opponent)] != [scored, conceded]:
        return None
    current, start = starting[0], 0
    intervals = {}
    for minute, leaving, entering in sorted(substitutions):
        if leaving != current or minute <= start or entering in intervals or minute in goals[opponent]:
            return None
        intervals[current] = start, minute
        current, start = entering, minute
    intervals[current] = start, duration
    if intervals.keys() != keepers or any(end-start != apps[pid][1] for pid, (start, end) in intervals.items()):
        return None
    return {pid: sum(start < minute <= end for minute in goals[opponent])
            for pid, (start, end) in intervals.items()}


def collect_bdf_matches(gaps, directory):
    """Use whole-match starters from reconciled UEFA sheets.

    The source's whole minute labels can hide halftime and added-time semantics.
    Derive player minutes only from unaltered starts, confirmed unused players,
    and documented regulation or full extra time.
    """
    from datetime import datetime
    from lxml import html

    plan = read(directory / "plan.json")
    targets = rows_by_club(gaps)
    proposals = {}

    @cache
    def report(match_id):
        file = directory / (match_id + ".html")
        if not file.exists():
            return None
        doc = html.parse(str(file))
        titles = doc.xpath("//title/text()")
        parsed = re.fullmatch(r"(.*?) - (.*?) \((\d+) - (\d+)\) (\d{2}/\d{2}/\d{4}) \| BDFutbol",
                              titles[0]) if titles else None
        if not parsed:
            return None
        tables = doc.xpath('//table[contains(concat(" ",normalize-space(@class)," ")," text-left ")]')
        if len(tables) != 6:
            return None
        sides = ({}, {})
        changes_in, changes_out = (Counter(), Counter()), (Counter(), Counter())
        for offset, table in enumerate(tables[:4]):
            starting = offset < 2
            side = offset % 2
            rows = table.xpath(".//tr[td[4]]")
            if starting and len(rows) != 11:
                return None
            for index, tr in enumerate(rows):
                player_cell = tr.xpath("./td[4]")[0]
                links = player_cell.xpath('.//a[contains(@href,"/j/")]')
                short = label(player_cell)
                person_id = links[0].get("href").rsplit("/", 1)[-1] if len(links) == 1 else "name:" + norm(short)
                if not short or person_id in sides[side]:
                    return None
                tags = defaultdict(list)
                for tag in tr.xpath(".//div[@title]"):
                    tags[tag.get("class")].append((tag.tail or "").strip())
                changes_in[side].update(tags["Entra"])
                changes_out[side].update(tags["Surt"])
                played = starting or bool(tags["Entra"])
                completed = starting and not any(tags[k] for k in ("Surt", "TV", "TG2", "L"))
                goals = len(tags["G"]) + len(tags["GP"])
                own = len(tags["GPP"])
                sides[side][person_id] = (short, played, starting, completed, goals, own, starting and index == 0)
        if changes_in != changes_out:
            return None
        date = datetime.strptime(parsed[5], "%d/%m/%Y").date().isoformat()
        score = (int(parsed[3]), int(parsed[4]))
        event_score = tuple(sum(p[4] for p in sides[side].values()) + sum(p[5] for p in sides[1-side].values())
                            for side in (0, 1))
        return date, score, sides, event_score

    for (file, team), rows in targets.items():
        coverage = plan.get(file, {}).get(team)
        if not coverage:
            continue
        fixtures = {(m["date"], m["home"], m["away"], m["homeGoals"], m["awayGoals"]): m
                    for m in edition(file)["matches"] if team in {m["home"], m["away"]}
                    and m.get("played", True) and not m.get("cancelled")}
        used, unknown_minutes, unknown_keeper = set(), set(), set()
        totals = defaultdict(Counter)
        labels = defaultdict(set)
        for match_id, home, away in coverage:
            match = report(match_id)
            if match is None:
                break
            date, score, sides, event_score = match
            key = (date, home, away, *score)
            m = fixtures.get(key)
            if m is None or key in used or m.get("forfeit") or m.get("awardedResult") or not isinstance(m.get("extraTime"), bool):
                break
            used.add(key)
            side = 0 if team == home else 1
            extra = m["extraTime"]
            if extra and int(file.split("-")[1]) <= 2003:
                # These editions may end extra time at a golden goal.
                duration = None
            else:
                duration = 120 if extra else 90
            for pid, (short, played, starting, completed, goals, _, lead_starter) in sides[side].items():
                labels[pid].add(short)
                totals[pid].update(appearances=int(played), starts=int(starting), goals=goals)
                if not played:
                    continue
                if completed and duration is not None:
                    totals[pid]["minutes"] += duration
                else:
                    unknown_minutes.add(pid)
                if completed and lead_starter and score == event_score:
                    totals[pid]["goalsConceded"] += event_score[1-side]
                else:
                    unknown_keeper.add(pid)
        else:
            if used != fixtures.keys():
                continue
            # A match sheet sometimes lacks the profile hyperlink for the same player.
            for pid in list(totals):
                if not pid.startswith("name:"):
                    continue
                matches = [linked for linked, other_names in labels.items() if not linked.startswith("name:")
                           and {norm(n) for n in labels[pid]} & {norm(n) for n in other_names}]
                if len(matches) == 1:
                    linked = matches[0]
                    totals[linked].update(totals.pop(pid))
                    labels[linked].update(labels.pop(pid))
                    if pid in unknown_minutes:
                        unknown_minutes.add(linked)
                    if pid in unknown_keeper:
                        unknown_keeper.add(linked)
            roster = [person for person in edition(file)["players"] if person["club"] == team]
            for row in rows:
                person = row["p"]
                linked = set(re.findall(r"https://www\.bdfutbol\.com/(?:[a-z]+/)?j/(j\d+\.html)", json.dumps(person)))
                candidates = []
                for pid, stats in totals.items():
                    strength = 3 if pid in linked else max(name_match(short, name) for short in labels[pid]
                                                           for name in names(person))
                    if not strength or not known_totals_match(row["stats"], stats, ("appearances", "starts", "goals")):
                        continue
                    if "appearances" not in row["stats"] and strength < 3:
                        continue
                    if strength == 1 and sum(any(name_match(short, name) for short in labels[pid]
                                                 for name in names(peer)) for peer in roster) != 1:
                        continue
                    candidates.append((strength, pid))
                if not candidates:
                    continue
                best = max(strength for strength, pid in candidates)
                selected = [pid for strength, pid in candidates if strength == best]
                if len(selected) != 1:
                    continue
                pid = selected[0]
                # For conceded the archive position must also be GK, and in every appearance
                # the candidate must be the unchanged keeper (lead starter in the provider list).
                values = {field: totals[pid][field] for field in row["fields"] if
                          field == "minutes" and pid not in unknown_minutes or
                          field == "goalsConceded" and pid not in unknown_keeper}
                if values:
                    season = file.split("-", 1)[1][:-5]
                    season_url = BDF + "t" + season + ("aCHA" if file.startswith("ucl-") else "aUEF") + ".html?tab=results"
                    key, proof = cite(row, season_url, values,
                                      "match sheets joined on teams, score and date; only documented whole-match appearances "
                                      "and unused listed players; goals checked against the match score",
                                      providerMatches=sorted(mid for mid, _, _ in coverage),
                                      providerPlayer=None if pid.startswith("name:") else "https://www.bdfutbol.com/en/j/" + pid,
                                      providerTotals={k: totals[pid][k] for k in ("appearances", "starts", "goals")})
                    proposals[key] = proof
    return proposals


def collect_bdf_profiles(gaps, directory, mapping, fetch):
    """Use the player match-log columns published by a BDFutbol profile."""
    from datetime import datetime
    from lxml import html

    directory.mkdir(parents=True, exist_ok=True)
    targets = defaultdict(list)
    for row in gaps:
        key = row["file"] + "|" + row["p"]["id"]
        profile = mapping.get(key)
        if profile and re.fullmatch(r"j\d+\.html", profile):
            targets[profile].append(row)
    proposals = {}
    rate_limited = False
    for profile, rows in sorted(targets.items(), key=lambda item: (-len(item[1]), item[0])):
        url = "https://www.bdfutbol.com/en/p/" + profile
        path = bdf_path(directory, url).with_suffix(".html.gz")
        if not path.exists() and fetch and not rate_limited:
            try:
                with urlopen(Request(url, headers={"User-Agent": AGENT}), timeout=20) as response:
                    payload = response.read()
                temporary = path.with_suffix(".tmp")
                temporary.write_bytes(gzip.compress(payload))
                temporary.replace(path)
                print("Cached", url, flush=True)
            except HTTPError as error:
                print(f"{error.code} {url}", flush=True)
                rate_limited = error.code in (401, 403, 429)
            except OSError as error:
                print(f"{url} {error}", flush=True)
            time.sleep(1.2)
        if not path.exists():
            continue
        with gzip.open(path, "rb") as stream:
            document = html.parse(stream)
        scripts = [s for s in document.xpath("//script/text()") if re.search(r"\bP\s*=\s*\[", s)]
        if len(scripts) != 1:
            continue
        titles = document.xpath("//title/text()")
        heading = re.fullmatch(r"Matches (.*) \| BDFutbol", titles[0]) if len(titles) == 1 else None
        if heading is None:
            continue
        try:
            data = json.JSONDecoder().raw_decode(re.search(r"\bP\s*=\s*(.*)", scripts[0], re.S)[1])[0]
        except json.JSONDecodeError:
            continue
        for row in rows:
            file, person, known = row["file"], row["p"], row["stats"]
            if not any(name_match(label, name) or name_match(name, label)
                       for label in heading[1].split(", ") for name in names(person)):
                continue
            if not {"starts", "appearances"} <= known.keys():
                continue
            competition, season = file[:-5].split("-", 1)
            code = {"ucl": "CHA", "uel": "UEF", "uecl": "UECL"}.get(competition)
            club = person["club"]
            team = resolve_team(file)
            fixtures = {(m["date"], m["home"], m["away"]): m for m in edition(file).get("matches", [])
                        if club in (m["home"], m["away"]) and m.get("played", True) and not m.get("cancelled")}
            checked = []
            conflicted = False
            for game in data:
                if len(game) != 27 or game[1] != code or game[26] != season or game[4] not in (0, 1):
                    continue
                home, away = team([game[5]]), team([game[18]])
                side = 0 if game[4] == 1 else 1
                if (home, away)[side] != club:
                    continue
                try:
                    date = datetime.strptime(game[3], "%d/%m/%Y").date().isoformat()
                except ValueError:
                    continue
                key = (date, home, away)
                archive = fixtures.get(key)
                if archive is None:
                    continue
                goals = archive["homeGoals"], archive["awayGoals"]
                start, sub, minutes, conceded = game[9], game[11], game[12], game[22]
                if (archive.get("forfeit") or archive.get("awardedResult") or (game[6], game[7]) != goals or
                    not all(type(v) is int and v >= 0 for v in (start, sub, minutes)) or
                    start not in (0, 1) or sub not in (0, 1) or start + sub > 1 or
                    minutes > (120 if archive.get("extraTime") else 90) or minutes and not (start or sub)):
                    conflicted = True
                    break
                allowed = goals[1-side]
                duration = 120 if archive.get("extraTime") else 90
                conceded_valid = (type(conceded) is int and 0 <= conceded <= allowed
                                  and (minutes != duration or conceded == allowed))
                checked.append((key, game[8], start, sub, minutes, conceded, conceded_valid))
            if conflicted or not checked or len({r[0] for r in checked}) != len(checked):
                continue
            starts = sum(r[2] for r in checked)
            appearances = starts + sum(r[3] for r in checked)
            if (appearances, starts) != (known["appearances"], known["starts"]):
                continue
            values = {}
            if "minutes" in row["fields"]:
                values["minutes"] = sum(r[4] for r in checked)
            if "goalsConceded" in row["fields"] and all(r[6] for r in checked if r[2] or r[3]):
                values["goalsConceded"] = sum(r[5] for r in checked if r[2] or r[3])
            if values:
                key, proof = cite(row, url + "?temp=" + season, values,
                                  "player match-log credited minutes and individual conceded goals; matched main-stage "
                                  "date, club, both teams, score and archived appearance/start totals",
                                  providerTotals={"appearances": appearances, "starts": starts},
                                  providerMatches=sorted(r[1] for r in checked),
                                  tableColumns={k: "Min" if k == "minutes" else "GC" for k in values})
                proposals[key] = proof
    return proposals


def collect_seriea_archive(gaps):
    """Promote individually sourced legacy Serie A keeper totals to the display field."""
    proposals = {}
    for row in gaps:
        file, fields, person = row["file"], row["fields"], row["p"]
        if not file.startswith("seriea-") or "goalsConceded" not in fields or person["position"] != "GK":
            continue
        value = person.get("leagueGoalsAgainst")
        if type(value) is not int or value < 0:
            continue
        season = file.split("-", 1)[1][:-5]
        sources = set(re.findall(r"https://www\.bdfutbol\.com/(?:en|es)/t/t" + season + r"3\d+\.html",
                                 json.dumps(person.get("sources", []))))
        if len(sources) != 1:
            continue
        review = person.get("threeSeasonReview")
        current = review.get("records", {}).get(season, {}) if isinstance(review, dict) else {}
        if current.get("goalsAgainst", value) != value:
            continue
        key, proof = cite(row, next(iter(sources)), {"goalsConceded": value},
                          "existing audited individual BDFutbol leagueGoalsAgainst; normalized for publication",
                          archiveField="leagueGoalsAgainst")
        proposals[key] = proof
    return proposals


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("provider", choices=["bdf", "tm", "bdf-matches", "bdf-profiles", "seriea-archive"])
    parser.add_argument("--gaps", type=Path, required=True)
    parser.add_argument("--cache", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true", help="Cache missing BDFutbol pages at a bounded rate.")
    parser.add_argument("--profiles", type=Path, help="JSON map of edition-file|player-id to corroborated BDFutbol profile filename.")
    parser.add_argument("--competition", action="append", choices=DOMESTIC)
    args = parser.parse_args()
    gaps = read(args.gaps)
    if args.provider != "seriea-archive" and args.cache is None:
        parser.error("--cache is required for the selected provider")
    if args.provider == "seriea-archive":
        proposals = collect_seriea_archive(gaps)
    elif args.provider == "bdf-profiles":
        if args.profiles is None:
            parser.error("--profiles is required for BDFutbol match logs")
        proposals = collect_bdf_profiles(gaps, args.cache, read(args.profiles), args.fetch)
    elif args.provider == "bdf-matches":
        proposals = collect_bdf_matches(gaps, args.cache)
    elif args.provider == "bdf":
        proposals = collect_bdf(gaps, args.cache, args.fetch, args.competition or list(DOMESTIC))
    else:
        proposals = collect_transfermarkt(gaps, args.cache)
    args.output.write_text(json.dumps(proposals, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(dict(Counter(field for proof in proposals.values() for field in proof["values"])))


if __name__ == "__main__":
    main()
