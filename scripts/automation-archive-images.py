"""Collect verified manager portraits and reuse season-qualified club crests."""
import argparse
from collections import Counter
from datetime import datetime, timezone, timedelta
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import runpy

from PIL import Image

collector = runpy.run_path(str(Path(__file__).with_name("collect-player-portraits.py")))
state = Path(".automation-state")
audit = Path("audit/automation")


def load(path):
    return json.loads(Path(path).read_text())


def save(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")
    tmp.replace(path)


def manager_images(limit, history, now):
    managers = load("data/manager-master.json")
    photos = load("data/emblems.json")["photos"] | load("data/portraits.json")
    sources = collector["Sources"](state/"wikimedia-cache")
    outcomes = Counter()
    errors = []
    missing = [key for key, row in managers.items() if not row.get("portrait")]
    remote = []
    for key in missing:
        row = managers[key]
        photo = photos.get(row.get("playerId"))
        if photo and photo.get("credit") and photo.get("license") and photo.get("source","").startswith("https://"):
            path = Path(photo["image"])
            if path.is_file() and path.suffix.lower() == ".webp":
                with Image.open(path) as decoded:
                    decoded.verify()
                row["portrait"] = dict(photo,playerPortrait=True)
                outcomes["reused"] += 1
                continue
        qids = {s.split("/")[-1] for s in row.get("sources",[]) if re.fullmatch(r"https://www.wikidata.org/wiki/Q[1-9]\d*",s)}
        if len(qids)==1 and row.get("born") and history.get(key,{}).get("nextAttempt","") <= now.isoformat():
            remote.append((key,qids.pop()))
    remote.sort(key=lambda item:(history.get(item[0],{}).get("lastAttempt",""),item[0]))
    for key,qid in remote[:limit]:
        row = managers[key]
        try:
            entity = collector["entities_for"](sources,[qid],"claims")[qid]
            births = {v["time"][1:11] for v in collector["values"](entity,"P569") if v.get("precision")==11}
            status = "identity_unconfirmed"
            if births == {row["born"]} and "Q5" in collector["refs"](entity,"P31"):
                images = collector["values"](entity,"P18")
                meta = collector["metadata"](sources,images)
                depicted = collector["depicted_people"](sources,meta)
                status,result = collector["stage_photo"](key,dict(images=images,name=row["nameOriginal"],proof={"wikidata":qid},priority="manager"),meta,depicted,sources,set())
                if result:
                    _, raw, record = result
                    path = Path("assets/collection/manager-portraits")/(key+".webp")
                    if path.exists():
                        status = "existing_unlinked_asset"
                    else:
                        path.write_bytes(raw)
                        row["portrait"] = dict(record["portrait"],image="./"+str(path))
                        status = "added"
            outcomes[status] += 1
        except (RuntimeError,OSError,ValueError) as exc:
            status = "provider_error"
            outcomes[status] += 1
            errors.append(str(exc)[:300])
        history[key] = {"type":"manager","provider":"Wikidata/Commons","attempts":history.get(key,{}).get("attempts",0)+1,
                        "status":status,"lastAttempt":now.isoformat(),"nextAttempt":(now+timedelta(hours=3 if errors else 168)).isoformat()}
        if errors:
            break
    if outcomes["added"] or outcomes["reused"]:
        save("data/manager-master.json",managers)
    return dict(missingBefore=len(missing),added=outcomes["added"],reused=outcomes["reused"],outcomes=dict(outcomes),errors=errors)


def emblem_images():
    catalog = load("data/emblems.json")
    registry = load("data/club-master.json")["clubs"]
    held = load("audit/club-emblem-round5-20261205.json")["remaining"]
    reused = 0
    pending = []
    for row in held:
        master = registry.get(row["canonicalId"],{})
        aliases = set(master.get("seasonIds",[]))
        if row["id"] not in aliases or master.get("country") != row["country"]:
            pending.append(row["edition"]+"|"+row["id"])
            continue
        year = int(row["season"][:4])
        context = catalog.get("contextualClubImages",{}).get(row["id"],{}).get(row["country"],{})
        if row["season"] in context:
            continue
        options = {p["image"]:p for alias in aliases for p in catalog["teams"].get(alias,[])
                   if p["from"]<=year<=p["through"] and p.get("source","").startswith("https://")
                   and re.match(r"^(public domain|CC0|CC BY)",p.get("license",""),re.I) and Path(p["image"]).is_file()}
        if len(options)!=1:
            pending.append(row["edition"]+"|"+row["id"])
            continue
        new = catalog.setdefault("contextualClubImages",{}).setdefault(row["id"],{}).setdefault(row["country"],{})
        new[row["season"]] = next(iter(options.values()))
        reused += 1
    if reused:
        save("data/emblems.json",catalog)
    return dict(reused=reused,added=0,pending=pending)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("module",choices=["managers","emblems"])
    parser.add_argument("--limit",type=int,default=5)
    args=parser.parse_args()
    os.environ["FOOTBALL_ARCHIVE_AUTOMATED"]="1"
    os.environ["FOOTBALL_ARCHIVE_REQUEST_LIMIT"]="35"
    history_file=state/"manager-history.json"
    history=load(history_file) if history_file.exists() else {}
    if args.module=="managers":
        result=manager_images(args.limit,history,datetime.now(timezone.utc))
        save(history_file,history)
    else:
        result=emblem_images()
    save(audit/(args.module+".json"),result)
    print(json.dumps(result,ensure_ascii=False))
