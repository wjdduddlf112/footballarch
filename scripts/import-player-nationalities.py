"""Add sourced citizenship and birth country for uniquely matched Archive players."""

import argparse
from collections import Counter, defaultdict
import csv
import gzip
import hashlib
from pathlib import Path
import runpy

helpers = runpy.run_path(str(Path(__file__).with_name("import-club-managers.py")))
read_json, write_json, norm = (helpers[name] for name in ("read_json","write_json","norm"))
DATA = Path("data")
ALIASES = {
    "koreasouth":"KOR","koreanorth":"PRK","turkiye":"TUR","bosniaherzegovina":"BIH",
    "czechrepublic":"CZE","cotedivoire":"CIV","republicofthecongo":"CGO",
    "drcongo":"COD","ireland":"IRL","unitedstates":"USA","ivorycoast":"CIV",
    "northmacedonia":"MKD"
}


def rows(directory,name):
    with gzip.open(directory / (name + ".csv.gz"),"rt",newline="") as file:
        yield from csv.DictReader(file)


def supplement(directory):
    profiles = {}
    for shard in (DATA / "players/profiles").glob("*.json"):
        profiles.update(read_json(shard))
    path = DATA / "player-nationalities.json"
    provenance = read_json(path)
    countries = read_json(DATA / "countries.json")
    nations = {norm(name):code for code,row in countries.items() for name in row["names"]} | ALIASES

    def country(value):
        code = nations.get(norm(value))
        return countries[code]["names"][0] if code in countries else value

    registry = read_json(DATA / "club-master.json")
    archive_club = {}
    club_names = defaultdict(set)
    for id_,club in registry["clubs"].items():
        for alias in [id_, *club["seasonIds"]]:
            archive_club[alias] = id_
        for label in [id_,club["name"],*club.get("aliases",[]),*club["seasonIds"]]:
            for key in helpers["club_keys"](label):
                club_names[key].add(id_)
    registered_clubs = {}
    for source in rows(directory,"clubs"):
        pool = club_names[norm(source["name"])]
        if not pool:
            pool = set().union(*(club_names[key] for key in helpers["club_keys"](source["name"])))
        if len(pool) == 1:
            registered_clubs[source["club_id"]] = next(iter(pool))

    people = defaultdict(list)
    for row in rows(directory,"players"):
        date = row["date_of_birth"].split(" ")[0]
        names = {row["name"]," ".join(filter(None,(row["first_name"],row["last_name"])))}
        if date and row["country_of_citizenship"] and row["url"].startswith("https://"):
            for name in names:
                if norm(name):
                    people[norm(name),date].append(row)
    attempts = {}
    source_ids = set()
    eligible = ("ucl","uel","uecl","premierleague","laliga","seriea","bundesliga","ligue1")
    for id_,player in profiles.items():
        if player["country"] or not player["born"] or id_ in provenance:
            continue
        recorded = {(archive_club.get(row["teamId"],row["teamId"]),row["season"])
                    for row in player["records"] if row["competition"] in eligible}
        if not recorded:
            continue
        matches = {row["player_id"]:row for name in [player["nameOriginal"],*player["aliases"]]
                   for row in people[norm(name),player["born"]]}
        if matches:
            attempts[id_] = (recorded,matches)
            source_ids.update(matches)

    memberships = defaultdict(set)
    for row in rows(directory,"appearances"):
        if row["player_id"] not in source_ids or row["player_club_id"] not in registered_clubs:
            continue
        stamp = row["date"]
        year = int(stamp[:4]) - (stamp[5:7] < "07")
        memberships[row["player_id"]].add((registered_clubs[row["player_club_id"]],f"{year}-{(year+1)%100:02}"))

    accepted, held = {}, Counter()
    for id_,(recorded,matches) in attempts.items():
        compatible = [(matches[ext],sorted(recorded & memberships[ext])) for ext in matches if recorded & memberships[ext]]
        if len(compatible) != 1:
            held["insufficient_or_ambiguous_same_season_club"] += 1
            continue
        row, proof = compatible[0]
        accepted[id_] = {"born":profiles[id_]["born"],"nationalities":[country(row["country_of_citizenship"])],
                         "source":row["url"],"externalId":row["player_id"],"identityEvidence":proof}
        if row["country_of_birth"]:
            accepted[id_]["birthCountry"] = country(row["country_of_birth"])
    source_bindings = Counter(row["externalId"] for row in accepted.values())
    accepted = {id_:row for id_,row in accepted.items() if source_bindings[row["externalId"]] == 1}
    provenance.update(accepted)
    write_json(path,dict(sorted(provenance.items())))
    write_json(Path("audit/player-nationality-batch-2-1-0.json"),{
        "initialUnknown":sum(not row["country"] for row in profiles.values()),
        "accepted":len(accepted),"withBirthCountry":sum("birthCountry" in row for row in accepted.values()),
        "candidateNameBirthMatches":len(attempts),"held":dict(held),"source":"https://github.com/dcaribou/transfermarkt-datasets",
        "license":"https://creativecommons.org/publicdomain/zero/1.0/",
        "inputHashes":{name:hashlib.sha256((directory / (name + ".csv.gz")).read_bytes()).hexdigest()
                       for name in ("players","appearances","clubs")}
    })
    print(len(accepted),"new citizenship sources; source field reports only one citizenship")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source",type=Path)
    supplement(parser.parse_args().source)
