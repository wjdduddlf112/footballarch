"""Reviewed portrait sources: official identity evidence + licensed media, no Wikidata endpoint.
Other official or editorial photos remain source references until reuse is authorized.
"""
import importlib.util
import json
from pathlib import Path
import re
from hashlib import sha256
from urllib.parse import urlencode
import argparse

spec=importlib.util.spec_from_file_location("core",Path(__file__).with_name("collect-player-portraits.py"))
core=importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)
MANIFEST=Path("audit/top-class-portrait-source-reviews.json")

def reviewed(rows,sources,stage):
    reviews=core.read(MANIFEST)
    plan={}
    result={}
    existing={**core.read(Path("data/emblems.json"))["photos"],**core.read(Path("data/portraits.json"))}
    reserved={core.file_key(core.urlsplit(v["source"]).path) for v in existing.values() if "commons.wikimedia.org" in v["source"]}
    occupied={sha256(Path(v["image"]).read_bytes()).hexdigest() for v in existing.values() if v["image"].startswith("./") and Path(v["image"]).is_file()}
    for p in rows:
        r=reviews.get(p["id"])
        if not r or r["born"]!=p.get("born") or core.normalized(r["name"])!=core.normalized(p["nameOriginal"]):
            continue
        outcome={"status":"external_candidates_manual_review","provider":"reviewed_sources","references":r.get("references",[]),"review":r["review"]}
        plan[p["id"]]=outcome
        if p["id"] in existing or not r.get("files"):
            continue
        clubs=[x for x in p.get("teams",[]) if core.normalized(x[1])==core.normalized(r["club"]) or core.club_name(x[1])==core.club_name(r["club"])]
        if not clubs or core.normalized(p.get("country") or "")!=core.normalized(r["country"]):
            outcome["status"]="reviewed_archive_identity_mismatch"
            continue
        proof={"wikidata":r["qid"],"birthDate":p["born"],"matchedClubs":clubs,"archiveNationality":[r["country"]],"recognizedNames":[r["name"]],"playerPage":r["identitySource"],"identityProvider":"reviewed_official_club","sourceReview":r["review"]}
        row={"proof":proof,"images":r["files"],"name":p["nameOriginal"],"priority":p["priority"]}
        try:
            info=core.metadata(sources,r["files"])
            depicted=core.depicted_people(sources,info)
            # Explicitly reviewed non-human item (stadium) only for the named file.
            if len(r["files"])==1:
                for item in info.values():
                    k=item["mediaId"]
                    depicted[k]=depicted.get(k,set())-set(r.get("nonPersonDepicts",[]))
            status,photo=core.stage_photo(p["id"],row,info,depicted,sources,reserved)
            outcome["status"]=status
            if photo:
                key,data,record=photo
                if record["sha256"] in occupied or key in reserved:
                    outcome["status"]="duplicate_image_source_or_bytes"
                    continue
                occupied.add(record["sha256"])
                reserved.add(key)
                (stage/record["file"]).write_bytes(data)
                result[p["id"]]=record
        except (OSError,ValueError,RuntimeError) as exc:
            outcome["status"]="provider_error"
            outcome["error"]=str(exc)[:1000]
    core.write(stage/"portraits.json",result)
    core.write(stage/"outcomes.json",plan)
    print(json.dumps({k:v["status"] for k,v in plan.items()},ensure_ascii=False))

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("inventory",type=Path)
    p.add_argument("cache",type=Path)
    p.add_argument("stage",type=Path)
    a=p.parse_args()
    a.stage.mkdir(parents=True,exist_ok=True)
    reviewed(core.read(a.inventory)["missing"],core.Sources(a.cache),a.stage)
