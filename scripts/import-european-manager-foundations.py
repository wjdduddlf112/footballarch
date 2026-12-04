"""Reconcile historical European matchday managers with Football Archive fixtures."""

import argparse
from collections import defaultdict
from copy import deepcopy
from hashlib import sha256
from pathlib import Path
import re
from runpy import run_path

helpers = run_path(str(Path(__file__).with_name("import-club-managers.py")))
read_json, write_json, norm, team_mapping, date_score_key = (
    helpers[name] for name in ("read_json", "write_json", "norm", "team_mapping", "date_score_key")
)
DATA = Path("data")
BDFUTBOL = "https://www.bdfutbol.com/en/"
TM = "https://www.transfermarkt.co.uk/spielbericht/index/spielbericht/"


def name_matches(left, right):
    first = [norm(part) for part in left.split() if norm(part)]
    second = [norm(part) for part in right.split() if norm(part)]
    return len(first) >= 2 and len(second) >= 2 and first[0] == second[0] and first[-1] == second[-1]


def register_bdfutbol(coach, profiles, master, team, known_teams):
    external = coach["id"]
    profile = profiles.get(external, {})
    direct = [id_ for id_, person in master.items() if person.get("identifiers", {}).get("bdfutbol") == external]
    if len(direct) == 1:
        return direct[0], None
    if len(direct) > 1:
        return None, "duplicate BDFutbol identifiers"
    full = profile.get("nameOriginal")
    if not full:
        return None, "no full name in match-linked manager profile"
    born = profile.get("born")
    possible = []
    for id_, person in master.items():
        names = [person["nameOriginal"], *person.get("aliases", [])]
        exact = any(norm(full) == norm(name) for name in names)
        date_agrees = bool(born and born == person.get("born"))
        name_agrees = exact or any(name_matches(full,name) for name in names)
        match_context = team in known_teams[id_]
        if name_agrees and (date_agrees or match_context or exact):
            possible.append((id_, exact, date_agrees, match_context))
    if born:
        full_tokens = {norm(part) for part in full.split()}
        already = {item[0] for item in possible}
        for id_, person in master.items():
            if id_ in already or person.get("born") != born:
                continue
            names = [person["nameOriginal"], *person.get("aliases", [])]
            if any(norm(name.split()[-1]) in full_tokens or norm(coach["name"]) == norm(name)
                   for name in names if name):
                possible.append((id_, False, True, team in known_teams[id_]))
    matches = []
    for id_, exact, date, context in possible:
        person = master[id_]
        if born and person.get("born") and not date:
            continue
        if date or (exact and context):
            matches.append(id_)
    if len(matches) > 1:
        return None, "multiple Archive manager IDs match profile and evidence"
    if matches:
        id_ = matches[0]
        person = master[id_]
        current = person.get("identifiers", {}).get("bdfutbol")
        if current is not None and current != external:
            return None, "conflicting BDFutbol profile ID"
        # Existing profile attributes belong to the common master. Add only the
        # cross-reference used to reconcile this edition.
        person.setdefault("identifiers", {})["bdfutbol"] = external
        return id_, None
    if possible:
        return None, "existing name candidate requires further identity corroboration"
    id_ = "m-bdfutbol-" + external
    master[id_] = {"nameOriginal":full, "nameKo":None, "born":born,
                   "nationalities":[], "aliases":[coach["name"]] if norm(coach["name"]) != norm(full) else [],
                   "playerId":None, "portrait":None, "sources":[coach["source"]],
                   "identifiers":{"bdfutbol":external}, "identityStatus":"match_linked_profile"}
    if country := profile.get("birthCountry"):
        master[id_]["birthCountry"] = country
    return id_, None


def transfermarkt_matches(archive, competition, source_rows, catalog, registry):
    resolve = team_mapping(archive, catalog, registry, competition)
    club_ids = {club["id"] for club in archive["clubs"]}
    canonical = {old: id_ for id_,row in registry["clubs"].items() for old in row["seasonIds"]}
    path = Path(__file__).with_name("data") / "transfermarkt-manager-club-aliases.json"
    aliases = read_json(path) if path.exists() else {}

    def resolve_side(names):
        direct = {id_ for name in names for id_ in aliases.get(name, [])}
        exact = direct & club_ids
        if len(exact) == 1:
            return next(iter(exact))
        candidates = {canonical.get(id_,id_) for id_ in direct}
        equivalent = {id_ for id_ in club_ids if canonical.get(id_,id_) in candidates}
        return next(iter(equivalent)) if len(equivalent) == 1 else resolve(names)

    lookup = defaultdict(list)
    for row in source_rows:
        teams = [resolve_side(choices) for choices in row["teams"]]
        if all(teams) and teams[0] != teams[1]:
            lookup[date_score_key(row["date"], *teams, row["score"])].append({**row,"archiveTeams":teams})
    return lookup


def transfermarkt_manager(name, master, known_teams, team, source):
    if not helpers["manager_candidate_name"](name):
        return None, "coach absent from Transfermarkt match report"
    ids = {
        id_ for id_, person in master.items()
        if any(norm(name) == norm(label) for label in [person["nameOriginal"], *person.get("aliases", [])])
        and (person.get("identityStatus") != "team_context_required" or team in known_teams[id_])
    }
    if len(ids) > 1:
        contextual = {id_ for id_ in ids if team in known_teams[id_]}
        if len(contextual) == 1:
            ids = contextual
    if len(ids) == 1 and (len(name.split()) >= 2 or team in known_teams[next(iter(ids))]):
        return next(iter(ids)), None
    if ids or len(name.split()) < 2:
        return None, "ambiguous name without an independent external manager identifier"
    id_ = "m-club-" + sha256(norm(name).encode()).hexdigest()[:16]
    if id_ in master:
        return None, "generated ID collides with a named manager"
    master[id_] = {"nameOriginal":name,"nameKo":None,"born":None,"nationalities":[],"aliases":[],
                   "playerId":None,"portrait":None,"sources":[source],"identityStatus":"source_name",
                   "identityKey":norm(name)}
    return id_, None


def match_id(match):
    return match.get("id") or f'{match["date"]}:{match["home"]}:{match["away"]}'


def exceptional(match):
    return match.get("forfeit") or match.get("awardedResult") or match.get("played") is False


def match_from_archive(original):
    row = {"id":match_id(original), "date":original["date"], "home":{"team":original["home"],"managers":[]},
           "away":{"team":original["away"],"managers":[]}, "score":[original["homeGoals"],original["awayGoals"]],
           "source":original["source"], "sourceMatchId":original.get("sourceMatchId") or "archive:" + match_id(original)}
    for key in ("extraTime", "awardedResult", "scoreAtAbandonment", "awardReason", "forfeit", "played", "neutral"):
        if key in original:
            row[key] = original[key]
    if score := original.get("penaltyShootout"):
        row["penalties"] = score if isinstance(score,list) else [score["home"],score["away"]]
    if exceptional(original):
        row["resultTreatment"] = "administrative_result"
    return row


def changes_for(key, reports, profile_cache, tm, master, known_teams, catalog, registry):
    competition, season = key.split("-", 1)
    out = DATA / "managers" / (key + ".json")
    original = read_json(DATA / (key + ".json"))
    old = read_json(out) if out.exists() else {}
    scope = original["evaluatedClubs"]
    prior = {row["id"]:row for row in old.get("matches", [])}
    bdf = {row["archiveId"]:row for row in reports.get("reports", [])}
    lookup = transfermarkt_matches(original, competition, tm.get((competition,int(season[:4])), []), catalog, registry)
    matches, held = [], []
    before = set(master)
    manual_path = Path(__file__).with_name("data") / "manager-matchday-evidence.json"
    manuals = read_json(manual_path).get(key,[]) if manual_path.exists() else []
    confirmed = {(match,evidence["team"]):evidence for evidence in manuals for match in evidence["matchIds"]}
    for fixture in original["matches"]:
        home, away = fixture["home"],fixture["away"]
        if (not set(scope).intersection([home,away]) or fixture.get("cancelled")
                or not all(isinstance(fixture.get(f"{side}Goals"),int) for side in ("home","away"))):
            continue
        id_ = match_id(fixture)
        row = deepcopy(prior[id_]) if id_ in prior else match_from_archive(fixture)
        report = bdf.get(id_, {})
        tms = lookup[date_score_key(row["date"], home, away, row["score"])]
        tm_row = next((candidate for candidate in tms if candidate["sourceId"] == row["sourceMatchId"]),None)
        tm_row = tm_row or (tms[0] if len(tms) == 1 else None)
        if exceptional(fixture):
            if not any(row[side]["managers"] for side in ("home","away")):
                row["resultTreatment"] = "administrative_result"
            matches.append(row)
            continue
        if id_ not in prior and "coaches" in report:
            row.update(sourceMatchId="bdfutbol:" + report["id"],source=report["source"],fixtureSource=fixture["source"])
        elif id_ not in prior and tm_row:
            row.update(sourceMatchId=tm_row["sourceId"],source=TM+tm_row["sourceId"],fixtureSource=fixture["source"])
        for side in ("home","away"):
            team_row = row[side]
            team = team_row["team"]
            if team not in scope:
                continue
            bdf_assignments = report["coaches"][report["archiveTeams"].index(team)] if "coaches" in report else []
            if bdf_assignments and not team_row["managers"]:
                decisions = [register_bdfutbol(c, profile_cache, master, team, known_teams) for c in bdf_assignments]
                if any(error for _,error in decisions):
                    held.extend({"match":id_,"team":team,"reason":error,"source":report["source"],"candidate":coach["source"]}
                                for coach,(_,error) in zip(bdf_assignments,decisions,strict=True) if error)
                else:
                    team_row.update(managers=list(dict.fromkeys(id_ for id_,_ in decisions)),
                                    managerSource=report["source"],managerEvidence="match_report",
                                    verificationStatus="source_matched")
                    if len(team_row["managers"]) > 1:
                        team_row["jointCommandEvidence"] = "two managers listed for the same team in the match report"
            if tm_row:
                i = tm_row["archiveTeams"].index(team)
                source = TM + tm_row["sourceId"]
                if not team_row["managers"]:
                    id_manager, error = transfermarkt_manager(tm_row["names"][i],master,known_teams,team,source)
                    if id_manager:
                        team_row.update(managers=[id_manager],managerSource=source,managerEvidence="match_report",
                                        verificationStatus="source_matched")
                    elif not bdf_assignments:
                        held.append({"match":id_,"team":team,"reason":error,"source":source})
                formation = " ".join((tm_row["formation"][i] or "").split())
                shape = re.fullmatch(r"(\d(?:-\d){2,4})(?: (?:Attacking|Defending|Diamond|double 6|flat))?",formation,re.I)
                if shape and sum(map(int,shape[1].split("-"))) == 10:
                    team_row.setdefault("formation",formation)
                    if team_row["formation"] == formation:
                        team_row.setdefault("formationSource",source)
            if evidence := confirmed.get((id_,team)):
                manager_id = evidence["managerId"]
                replaced = evidence.get("replaceOnly")
                expected = replaced or evidence.get("expectedManager")
                if expected and team_row["managers"] not in ([],[expected],[manager_id]):
                    raise ValueError(f"Matchday replacement would overwrite different coach: {id_} {team}")
                if not team_row["managers"] or expected:
                    if manager_id not in master:
                        master[manager_id] = evidence["profile"]
                    team_row.update(managers=[manager_id],managerSource=evidence["managerSource"],
                                    managerEvidence=evidence["managerEvidence"],managerRole=evidence["managerRole"],
                                    corroboratingSources=evidence["corroboratingSources"],verificationStatus="source_matched")
                    suspended = evidence.get("headManager") or (replaced if evidence.get("replacementIsSuspension",True) else None)
                    if suspended:
                        team_row.update(headManager=suspended,availability="touchline_suspended")
                    if date := evidence.get("sourceDates",{}).get(id_):
                        if date != row["date"]:
                            team_row["sourceMatchDate"] = date
            if team_row["managers"]:
                known_teams_for_side = [known_teams[manager_id] for manager_id in team_row["managers"]]
                for teams in known_teams_for_side:
                    teams.add(team)
        matches.append(row)
    sources = old.get("source") or {
        "url":reports.get("seasonSource", BDFUTBOL) if reports else helpers["TRANSFERMARKT_SOURCE"]["url"],
        "credit":"BDFutbol match reports and Football Archive fixtures",
        "license":BDFUTBOL+"c/informacio.html",
        "changes":"Corroborated and independently keyed match facts. No original pages or media copied."
    }
    edition = {**old,"competition":competition,"season":season,"teamType":"club",
               "eligibleTeams":scope,"matches":matches,"evaluations":old.get("evaluations",[]),
               "source":sources,"expectedMatches":len(matches)}
    write_json(out,edition,compact=True)
    return {"oldMatches":len(prior),"newMatches":len(set(row["id"] for row in matches)-prior.keys()),
            "newManagers": sorted(master.keys()-before),
            "holds":held,"bdfutbolList":reports.get("seasonSource")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reports", type=Path)
    parser.add_argument("transfermarkt", type=Path)
    parser.add_argument("audit", type=Path)
    parser.add_argument("editions", nargs="+")
    args = parser.parse_args()
    master_path = DATA / "manager-master.json"
    master = read_json(master_path)
    used = read_json(DATA / "managers/index.json")["records"]
    catalog = read_json(DATA / "clubs.json")
    registry = read_json(DATA / "club-master.json")
    canonical = {team:club for club,row in registry["clubs"].items() for team in row["seasonIds"]}
    known_teams = defaultdict(set, {id_:{team for row in items for team in
       (row["team"], *(alias for alias, club in canonical.items() if club == canonical.get(row["team"], row["team"])))}
       for id_,items in used.items()})
    profiles_path = args.reports / "bdfutbol-coaches.json"
    profiles = read_json(profiles_path) if profiles_path.exists() else {}
    tm = helpers["from_transfermarkt"](args.transfermarkt)
    audit = read_json(args.audit) if args.audit.exists() else {}
    for edition in args.editions:
        if not re.fullmatch(r"(?:uel|uecl)-\d{4}-\d{2}",edition):
            raise ValueError(f"Outside European manager foundation scope: {edition}")
        path = args.reports / (edition + ".json")
        result = changes_for(edition,read_json(path) if path.exists() else {},profiles,tm,
                             master,known_teams,catalog,registry)
        if edition in audit:
            result["oldMatches"] = min(result["oldMatches"],audit[edition]["oldMatches"])
            result["newMatches"] = len(read_json(DATA / "managers" / (edition + ".json"))["matches"]) - result["oldMatches"]
            result["newManagers"] = sorted(set(result["newManagers"]) | set(audit[edition]["newManagers"]))
        audit[edition] = result
        print(edition, result["newMatches"], "added fixtures,", len(result["newManagers"]), "new profiles,",
              len(result["holds"]),"held source assignments")
    write_json(master_path, master)
    write_json(args.audit,audit)


if __name__ == "__main__":
    main()
