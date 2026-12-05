"""Add staged, attributed portraits without changing existing entries or files."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil

from PIL import Image

CATALOG = Path("data/portraits.json")
PORTRAITS = Path("assets/collection/portraits")
AUDIT = Path("audit/player-portrait-sources-2026-12.json")


def load(path):
    return json.loads(path.read_bytes())


def write(path,value):
    path.write_text(json.dumps(value,ensure_ascii=False,indent=2) + "\n",encoding="utf-8")


def add(stage_paths):
    registry = load(CATALOG)
    legacy = load(Path("data/emblems.json"))["photos"]
    existing = legacy | registry
    directory = {row[0]:row for row in load(Path("data/players/search.json"))[0]}
    redirects = load(Path("data/players/redirects.json"))
    assets = {sha256(Path(row["image"]).read_bytes()).hexdigest() for row in existing.values()
              if row["image"].startswith("./") and Path(row["image"]).is_file()}
    audit = load(AUDIT) if AUDIT.is_file() else {}
    verified_people = {row["identity"]["wikidata"] for row in audit.values()}
    sources = {row["source"] for row in existing.values()}
    additions = {}
    items = []
    for stage in stage_paths:
        for id_,record in load(stage/"portraits.json").items():
            if id_ not in directory or id_ in redirects:
                raise ValueError(f"Not a canonical player: {id_}")
            if id_ in existing or id_ in additions:
                continue
            photo = record["portrait"]
            if photo["source"] in sources:
                raise ValueError(f"Duplicate image source: {id_}")
            if directory[id_][3] != record["identity"]["birthDate"] or not record["identity"]["matchedClubs"]:
                raise ValueError(f"PORTRAIT identity mismatch: {id_}")
            subject = record["identity"]["wikidata"]
            if subject in verified_people:
                raise ValueError(f"Portrait subject already linked to a different player: {id_}")
            name = stage/record["file"]
            digest = sha256(name.read_bytes()).hexdigest()
            if digest != record["sha256"] or digest in assets:
                raise ValueError(f"Duplicate or mismatched image bytes: {id_}")
            with Image.open(name) as image:
                image.load()
                if image.format != "WEBP" or min(image.size) < 90 or image.width > 240 or image.height > 320:
                    raise ValueError(f"Unsupported portrait dimensions: {id_}")
            destination = PORTRAITS/(id_+".webp")
            if destination.exists():
                raise ValueError(f"Refusing to replace portrait: {id_}")
            items.append((name,destination))
            sources.add(photo["source"])
            assets.add(digest)
            verified_people.add(subject)
            additions[id_] = {"image":"./"+str(destination),**photo}
            audit[id_] = {k:record[k] for k in ("sha256","identity","priority","imageIdentity","originalFile") if k in record}
    for source,destination in items:
        shutil.copyfile(source,destination)
    external_path = Path("data/portraits-external.json")
    external = load(external_path)
    if additions.keys() & external.keys():
        write(external_path, {key: value for key, value in external.items() if key not in additions})
    write(CATALOG,registry | additions)
    write(AUDIT,audit)
    print(f"Added {len(additions)} canonical player portraits")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stages",nargs="+",type=Path)
    add(parser.parse_args().stages)
