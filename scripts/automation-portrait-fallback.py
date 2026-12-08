"""Independent of the Wikidata query endpoint: Wikipedia revision identity and Commons media.
Openverse is discovery only; non-Commons candidates are never auto-registered.
"""
import argparse
from collections import defaultdict
from datetime import date
import importlib.util
import json
from pathlib import Path
import re
from urllib.parse import urlencode
import mwparserfromhell as mw

spec = importlib.util.spec_from_file_location("collector", Path(__file__).with_name("collect-player-portraits.py"))
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)

def plain(code):
    return mw.parse(str(code)).strip_code().strip()

def field(box, key):
    return box.get(key).value if box.has(key) else ""

def source_date(value):
    for t in mw.parse(str(value)).filter_templates():
        name = str(t.name).strip().casefold().replace("_"," ")
        if name in {"birth date","birth date and age","birth-date","birth-date and age","bda","birth date and age2"}:
            try:
                return date(*(int(str(t.get(str(i)).value).strip()) for i in (1,2,3))).isoformat()
            except (ValueError, TypeError):
                return None
    raw = plain(value)
    return raw if re.fullmatch(r"\d{4}-\d{2}-\d{2}",raw) else None

def norm_country(value):
    value = re.sub(r"\b(?:national football team|national team|under[- ]?\d+|u[- ]?\d+|olympic football team|olympic)\b","",value,flags=re.I)
    return core.normalized(value)

def verify(player,page,club_keys,club_names,countries):
    props = page.get("pageprops",{})
    qid = props.get("wikibase_item","")
    revs = page.get("revisions",[])
    if "disambiguation" in props or not re.fullmatch(r"Q\d+",qid) or not revs:
        return None
    rev = revs[0]
    code = rev.get("slots",{}).get("main",{}).get("content","")
    if not code or not rev.get("revid"):
        return None
    boxes = [t for t in mw.parse(code).filter_templates(recursive=False)
             if core.normalized(str(t.name)) == "infoboxfootballbiography"]
    if len(boxes)!=1:
        return None
    box = boxes[0]
    title = re.sub(r" \([^)]*\)$","",page["title"])
    wanted = {core.normalized(x) for x in [player["nameOriginal"],*player.get("aliases",[])]}
    names = [title,plain(field(box,"name")),plain(field(box,"fullname")),plain(field(box,"full_name"))]
    if not wanted.intersection(core.normalized(x) for x in names if x):
        return None
    if not player.get("born") or source_date(field(box,"birth_date")) != player["born"]:
        return None
    expected = core.archive_clubs(player,club_keys,club_names)
    clubs = []
    represented = []
    for param in box.params:
        key = str(param.name).strip().casefold()
        if re.fullmatch(r"clubs\d+",key):
            val = plain(param.value)
            for label in [val,*[str(l.title) for l in param.value.filter_wikilinks()]]:
                matches = expected.intersection(club_names.get(core.club_name(label),set()))
                if matches:
                    clubs.append([None,label,sorted(matches)])
                    break
        if re.fullmatch(r"nationalteam\d+",key):
            represented.append(plain(param.value))
    known = {countries.get(norm_country(x),norm_country(x)) for x in
             [*player.get("nationalities",[]),*player.get("nationalTeams",[]),player.get("country")] if x}
    actual = {countries.get(norm_country(x),norm_country(x)) for x in represented if x}
    # A national-team affiliation corroborates nationality context, not legal citizenship.
    if not clubs or not known.intersection(actual):
        return None
    return {"wikidata":qid,"birthDate":player["born"],"matchedClubs":clubs,
            "archiveNationality":sorted(known),"representedNationalTeams":represented,
            "citizenships":[],"recognizedNames":[x for x in names if x],
            "playerPage":"https://en.wikipedia.org/?oldid="+str(rev["revid"]),
            "articleImage":page.get("pageimage"),"identityProvider":"wikipedia_revision",
            "revisionId":rev["revid"]}

def country_map():
    result = {}
    for key, row in core.read(Path("data/countries.json")).items():
        for x in [key,row["nameKo"],*row["names"]]:
            result[norm_country(x)] = key
    return result

def candidate_pages(sources,rows):
    names = []
    for p in rows:
        n=p["nameOriginal"]
        names += [n,*p.get("aliases",[])[:2],n+" (footballer)"]
        if p.get("born"):
            names.append(n+" (footballer, born "+p["born"][:4]+")")
    pages=[]
    for group in core.batches((n for n in names if n and "|" not in n),15):
        response=sources.query(core.WIKI,action="query",titles="|".join(group),redirects="1",
          prop="pageprops|pageimages|revisions",pilicense="free",piprop="name",rvprop="ids|content",rvslots="main")
        pages.extend(response["query"]["pages"])
    return list({p["pageid"]:p for p in pages if p.get("pageid")}.values())

def commons_candidates(sources,name):
    phrase=re.sub(r'["\\\r\n]',' ',name).strip()
    response=sources.query(core.COMMONS,action="query",list="search",srnamespace=6,
      srsearch='"'+phrase+'"',srlimit=5)
    return [x["title"].removeprefix("File:") for x in response["query"]["search"]]

def search(rows,sources):
    pages=candidate_pages(sources,rows)
    keys,aliases=core.club_aliases()
    countries=country_map()
    plan={}
    for p in rows:
        base={"name":p["nameOriginal"],"priority":p["priority"],"provider":"wikipedia_commons"}
        matches=[proof for page in pages if (proof:=verify(p,page,keys,aliases,countries))]
        if len(matches)!=1:
            plan[p["id"]]={**base,"status":"fallback_identity_unconfirmed" if not matches else "multiple_verified_candidates"}
            continue
        proof=matches[0]
        images=[proof["articleImage"]] if proof.get("articleImage") else []
        # Article image plus file search; only singleton Commons depiction can pass automation.
        # Keep the actual verified article image first; a search result cannot displace it.
        images=images+core.alternative_files(sources,proof,p["nameOriginal"])
        plan[p["id"]]={**base,"proof":proof,"images":list(dict.fromkeys(images))[:10],
          "status":"identity_confirmed" if images else "no_free_profile_image"}
    seen=defaultdict(list)
    for id_,row in plan.items():
        if row.get("proof"):
            seen[row["proof"]["wikidata"]].append(id_)
    for group in seen.values():
        if len(group)>1:
            for id_ in group:
                plan[id_]["status"]="entity_matches_multiple_archive_ids"
    return plan

def cached_json(sources,url):
    from hashlib import sha256
    cache=sources.cache/(sha256(url.encode()).hexdigest()+".json")
    if not cache.exists():
        core.write(cache,json.loads(sources.get(url,2_000_000)))
    return core.read(cache)

def openverse(sources,player):
    # Non-Wikimedia discovery only. Preserve actual landing and image URLs,
    # creator, advertised rights and provider. No automatic rights inference.
    name=player["nameOriginal"]
    club=next((x[1] for x in player.get("teams",[]) if len(x)>1),"")
    q=name+" "+club if club else name+" football"
    providers={}
    errors={}
    queries={"openverse":("https://api.openverse.org/v1/images/?"+urlencode({"q":q,"page_size":8}),"results"),
             "internet_archive":("https://archive.org/advancedsearch.php?"+urlencode({"q":'mediatype:image AND (title:"'+name.replace('"','')+'" OR description:"'+name.replace('"','')+'")',"fl[]":["identifier","title","creator","licenseurl"],"rows":5,"output":"json"},doseq=True),"response")}
    for provider,(url,key) in queries.items():
        try:
            payload=cached_json(sources,url)
            items=payload[key] if provider=="openverse" else payload[key]["docs"]
            if not isinstance(items,list):
                raise ValueError("unexpected response")
            if provider=="openverse":
                providers[provider]=[{k:item.get(k) for k in ("title","creator","license","license_version","foreign_landing_url","url","provider","source")} for item in items[:8]]
            else:
                providers[provider]=[{**item,"foreign_landing_url":"https://archive.org/details/"+item["identifier"]} for item in items if item.get("identifier")]
        except (OSError,ValueError,RuntimeError,KeyError) as exc:
            errors[provider]=str(exc)[:1000]
    return providers,errors

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("inventory",type=Path)
    p.add_argument("cache",type=Path)
    p.add_argument("stage",type=Path)
    p.add_argument("--discovery-only",action="store_true")
    a=p.parse_args()
    a.stage.mkdir(parents=True,exist_ok=True)
    sources=core.Sources(a.cache)
    rows=core.read(a.inventory)["missing"]
    if a.discovery_only:
        plan={}
        for row in rows:
            try:
                candidates,errors=openverse(sources,row)
                status="external_candidates_manual_review" if any(candidates.values()) else ("provider_error" if errors and not candidates else "no_external_candidates")
                plan[row["id"]]={"status":status,"provider":"openverse_internet_archive","candidates":candidates,"providerErrors":errors}
            except (OSError,ValueError,RuntimeError) as exc:
                plan[row["id"]]={"status":"provider_error","provider":"openverse","error":str(exc)[:1000]}
                break
        core.write(a.stage/"portraits.json",{})
    else:
        plan=search(rows,sources)
        core.write(a.stage/"plan.json",plan)
        core.write(a.stage/"portraits.json",core.source_photos(plan,sources,a.stage))
    core.write(a.stage/"outcomes.json",plan)
    print(json.dumps({k:v["status"] for k,v in plan.items()},ensure_ascii=False),flush=True)
