"""Add verified portrait and identity fields to managers created in this import."""

import argparse
from collections import Counter
from datetime import date
from hashlib import sha256
from pathlib import Path
from runpy import run_path
from shutil import copyfile

from PIL import Image

helpers = run_path(str(Path(__file__).with_name("import-club-managers.py")))
read, write = helpers["read_json"], helpers["write_json"]
MASTER = Path("data/manager-master.json")
AUDIT = Path("audit/manager-foundation-profiles.json")


def apply(research, stage):
    proposal = read(research)
    imported = {id_ for row in read(Path("audit/manager-european-foundations.json")).values()
                for id_ in row["newManagers"]}
    managers = read(MASTER)
    records = read(Path("data/managers/index.json"))["records"]
    players = {id_:row for shard in Path("data/players/profiles").glob("*.json") for id_,row in read(shard).items()}
    existing_portraits = [row["portrait"] for row in managers.values() if row.get("portrait")]
    sources = {row["source"] for row in existing_portraits}
    hashes = {sha256(Path(row["image"]).read_bytes()).hexdigest() for row in existing_portraits}
    photos = read(stage / "portraits.json")
    verified_player_photos = read(Path("data/portraits.json"))
    photo_proof = read(Path("audit/player-portrait-sources-2026-12.json"))
    used_players = {row["playerId"] for row in managers.values() if row.get("playerId")}
    audit = read(AUDIT) if AUDIT.exists() else {}
    totals = Counter()
    for id_, item in proposal["confirmed"].items():
        if id_ not in imported or id_ not in managers:
            continue
        row, proof = managers[id_], item["evidence"]
        born = date.fromisoformat(proof["born"])
        if row.get("born") not in (None, "", born.isoformat()) or any(
                date.fromisoformat(entry["firstMatch"]).year - born.year < 18 for entry in records[id_]):
            audit[id_] = {"state":"conflicting_birth_date","proof":proof}
            continue
        patch = {name:value for name,value in item["patch"].items() if name != "sources" and not row.get(name)}
        if player := patch.get("playerId"):
            if player in used_players or players.get(player,{}).get("born") != proof["born"]:
                patch.pop("playerId")
                patch.pop("nameKo",None)
            else:
                used_players.add(player)
        linked = patch.get("playerId") or row.get("playerId")
        photo = photos.get(id_)
        if photo and not row.get("portrait") and photo["identity"]["wikidata"] == proof["wikidata"]:
            file = stage / photo["file"]
            digest = sha256(file.read_bytes()).hexdigest()
            if digest != photo["sha256"]:
                raise ValueError(f"Staged media checksum changed for {id_}")
            with Image.open(file) as image:
                image.load()
                if image.format != "WEBP" or not (90 <= image.width <= 240 and 90 <= image.height <= 320):
                    raise ValueError(f"Unexpected WebP dimensions for {id_}")
            if photo["portrait"]["source"] not in sources and digest not in hashes:
                target = Path("assets/collection/manager-portraits") / (id_ + ".webp")
                if target.exists():
                    raise ValueError(f"Unexpected existing portrait {target}")
                copyfile(file,target)
                patch["portrait"] = {"image":"./"+target.as_posix(), **photo["portrait"]}
                proof["photoIdentity"] = photo["imageIdentity"]
                proof["photoSha256"] = digest
                hashes.add(digest)
                sources.add(photo["portrait"]["source"])
        if not row.get("portrait") and not patch.get("portrait") and linked in verified_player_photos:
            license_evidence = photo_proof.get(linked,{}).get("identity",{}).get("wikidata")
            if license_evidence == proof["wikidata"] and players[linked]["born"] == proof["born"]:
                patch["portrait"] = {**verified_player_photos[linked],"playerPortrait":True}
                proof["photoFromPlayerId"] = linked
        row.update(patch)
        row["sources"] = list(dict.fromkeys([*row["sources"],proof["source"],*item["patch"].get("sources",[])]))
        row.setdefault("identifiers",{}).setdefault("wikidata",proof["wikidata"])
        totals.update(patch.keys())
        audit[id_] = {"state":"verified","addedFields":sorted(set(patch) | set(audit.get(id_,{}).get("addedFields",[]))),
                      "proof":proof}
    for id_, state in proposal["decisions"].items():
        if id_ in imported and id_ not in audit:
            audit[id_] = {"state":state}
    write(MASTER,managers)
    write(AUDIT,audit)
    print("Newly confirmed manager fields",dict(totals))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("research",type=Path)
    parser.add_argument("stage",type=Path)
    args = parser.parse_args()
    apply(args.research,args.stage)
