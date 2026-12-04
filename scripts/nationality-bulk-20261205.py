"""One-time nationality evidence import. Reads public source data only; never changes identity or evaluation."""
import csv, gzip, hashlib, io, json, re, time, unicodedata, urllib.request, urllib.parse
from collections import defaultdict, Counter
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from urllib.error import HTTPError

ROOT=Path("data")
def read(path): return json.loads(path.read_text(encoding="utf-8"))
def save(path,data): path.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
def norm(v): return "".join(c for c in unicodedata.normalize("NFKD",str(v or "").casefold()) if c.isalnum())
def clubkeys(v):
    return {norm(v),norm(re.sub(r"\b(?:FC|CF|AFC|AC|AS|FK|SK|SC|SAD|Calcio|Football Club)\b"," ",str(v or ""),flags=re.I))}-{""}
def get(url):
    for i in range(2):
        try:
            req=urllib.request.Request(url,headers={"User-Agent":"FootballArchiveNationalityAudit/1.0 (https://github.com/wjdduddlf112/footballarch)"})
            with urllib.request.urlopen(req,timeout=75) as res: return res.read()
        except Exception as e:
            if i: raise
            time.sleep(1)
def jget(url,params): return json.loads(get(url+"?"+urllib.parse.urlencode(params)))
def csvrows(raw): return csv.DictReader(io.StringIO(raw.decode("utf-8-sig"),newline=""))
def dob(v):
    v=str(v or "").strip()
    for fmt in ("%Y-%m-%d","%d.%m.%Y","%d/%m/%Y"):
        try: return datetime.strptime(v[:10],fmt).date().isoformat()
        except ValueError: pass
    return ""
def cleanname(v): return re.sub(r"\s*\(\d+\)\s*$","",str(v or "")).strip()
countries=read(ROOT/"countries.json")
country_map={norm(n):v["names"][0] for v in countries.values() for n in v["names"]}
for alias,canon in {"Bosnia-Herzegovina":"Bosnia and Herzegovina","Cote d'Ivoire":"Côte d'Ivoire","Ivory Coast":"Côte d'Ivoire","Republic of Ireland":"Republic of Ireland","Ireland":"Republic of Ireland","South Korea":"Korea Republic","Korea, South":"Korea Republic","North Korea":"North Korea","Korea, North":"North Korea","Türkiye":"Turkey","Czechia":"Czech Republic","DR Congo":"DR Congo","Congo DR":"DR Congo","Congo-Kinshasa":"DR Congo","Democratic Republic of the Congo":"DR Congo","USA":"United States","United States of America":"United States","Cape Verde Islands":"Cape Verde","Cabo Verde":"Cape Verde"}.items():
    country_map[norm(alias)]=canon
def country(v): return country_map.get(norm(v),str(v or "").strip())
def valid_country(v): return bool(v and norm(v) not in {"na","none","unknown","withoutcountry","stateless","notavailable"} and re.search(r"[A-Za-z]",v))
profiles={}
for p in sorted((ROOT/"players/profiles").glob("*.json")): profiles.update(read(p))
provenance=read(ROOT/"player-nationalities.json")
old_prov=json.loads(json.dumps(provenance))
master=read(ROOT/"player-master.json")
registry=read(ROOT/"club-master.json")["clubs"]
club_alias=defaultdict(set)
archive_club={}
for cid,c in registry.items():
    for k in [cid,*c.get("seasonIds",[])]: archive_club[k]=cid
    for label in [cid,c.get("name"),*c.get("aliases",[]),*c.get("seasonIds",[])]:
        for k in clubkeys(label): club_alias[k].add(cid)
def resolved_club(label):
    exact=club_alias[norm(label)]
    if len(exact)==1: return set(exact)
    if exact: return set()
    pool=set().union(*(club_alias[k] for k in clubkeys(label)))
    return pool if len(pool)==1 else set()
def profile_clubs(p):
    out=set()
    for rec in p.get("records",[])+p.get("selections",[]):
        if rec.get("teamId"): out.add(archive_club.get(rec["teamId"],rec["teamId"]))
        out.update(resolved_club(rec.get("team")))
    for field in ("earlyCareer","clubCareer"):
        career=p.get(field)
        if isinstance(career,dict):
            for spell in career.get("spells",[]):
                for label in [spell.get("club"),spell.get("clubPage")]:
                    out.update(resolved_club(label))
    return out
def labels(p):
    return {norm(x) for x in [p.get("nameOriginal"),*p.get("aliases",[])] if norm(x)}
def source_names(p):
    return {norm(x) for x in [cleanname(p.get("player_name")),p.get("Full name"),p.get("Name in home country"),p.get("name")," ".join(filter(None,[p.get("first_name"),p.get("last_name")]))] if norm(x)}
missing={i:p for i,p in profiles.items() if not p.get("nationalities")}
targets={i:p for i,p in missing.items() if p.get("born") and i not in provenance}
bykey=defaultdict(set)
for i,p in targets.items():
    for n in labels(p): bykey[n,p["born"]].add(i)
clubsets={i:profile_clubs(p) for i,p in targets.items()}
candidates=defaultdict(list)
errors=[]
source_counts=Counter()
def add(i,nations,source,evidence,kind,ext=None):
    nations=list(dict.fromkeys(country(x) for x in nations if valid_country(x)))
    if not nations: return
    candidates[i].append({"nationalities":nations,"source":source,"identityEvidence":evidence,"kind":kind,**({"externalId":str(ext)} if ext else {})})
def matches(names,date):
    ids=set().union(*(bykey[n,date] for n in names)) if names and date else set()
    return ids if len(ids)==1 else set()
def team_match(i,team):
    a=resolved_club(team)
    return sorted(a & clubsets[i])
# Dataset 1: historical club squads, including past seasons not covered by match datasets.
SQUAD_SHA="c3b1a84df8ea74e14c7e757ad90eb4c4f4234808"
squad_paths=[f"data/{year}/{league}.csv" for year in range(2004,2021) for league in ("1_bundesliga","championship","eredivisie","liga_nos","ligue_1","premier_league","premier_liga","primera_division","serie_a")]
def squadfile(path):
    url=f"https://raw.githubusercontent.com/ewenme/squads/{SQUAD_SHA}/{path}"
    try:
        rows=[]
        for row in csvrows(get(url)):
            for i in matches({norm(row.get("player_name"))},dob(row.get("date_of_birth"))):
                proof=team_match(i,row.get("club_name"))
                if proof and valid_country(row.get("nationality")):
                    rows.append((i,[row["nationality"]],f"https://github.com/ewenme/squads/blob/{SQUAD_SHA}/{path}",[[proof[0],row.get("season"),row.get("player_name")]],"squad",None))
        return path,rows,None
    except Exception as e: return path,[],str(e)
with ThreadPoolExecutor(max_workers=8) as pool:
    for path,rows,err in pool.map(squadfile,squad_paths):
        if err: errors.append({"source":path,"error":err})
        else:
            source_counts["squadFiles"]+=1
            for row in rows: add(*row)
print("squad files",source_counts["squadFiles"],"matched targets",len(candidates),flush=True)
# Dataset 2: Transfermarkt profile and match records. The profile country field is citizenship, not birthplace.
base="https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data/"
ext_members=defaultdict(set)
ext_records=defaultdict(list)
try:
    raw=get(base+"players.csv.gz")
    source_counts["dcaribouPlayersBytes"]=len(raw)
    for row in csvrows(gzip.decompress(raw)):
        for i in matches(source_names(row),dob(row.get("date_of_birth"))):
            if valid_country(row.get("country_of_citizenship")) and str(row.get("url","")).startswith("https://"):
                ext_records[str(row["player_id"])].append((i,row))
    clubs={str(row["club_id"]):resolved_club(row.get("name")) for row in csvrows(gzip.decompress(get(base+"clubs.csv.gz")))}
    for row in csvrows(gzip.decompress(get(base+"appearances.csv.gz"))):
        ext=str(row.get("player_id"))
        if ext in ext_records: ext_members[ext].update(clubs.get(str(row.get("player_club_id")),set()))
    for ext,rows in ext_records.items():
        for i,row in rows:
            proof=sorted((ext_members[ext] | resolved_club(row.get("current_club_name"))) & clubsets[i])
            if proof: add(i,[row["country_of_citizenship"]],row["url"],proof,"citizenship",ext)
    source_counts["dcaribouMatchedIds"]=len(ext_records)
except Exception as e: errors.append({"source":base,"error":str(e)})
print("after dcaribou",len(candidates),flush=True)
# Dataset 3: wider historical Transfermarkt profile snapshot. Same external ID or squad evidence corroborates identity.
SALIM_SHA="da9227e1f42baf74561324290dbf1ad2e3c00edd"
salim_path="datalake/transfermarkt/player_profiles/player_profiles.csv"
try:
    raw=get(f"https://raw.githubusercontent.com/salimt/football-datasets/{SALIM_SHA}/{salim_path}")
    source_counts["salimProfileBytes"]=len(raw)
    for row in csvrows(raw):
        date=dob(row.get("Date of birth"))
        for i in matches(source_names(row),date):
            ext=str(row.get("player_id",""))
            proof=sorted((ext_members[ext]|resolved_club(row.get("Current club")))&clubsets[i])
            # The independent historical squad data also proves the same name/date/team identity.
            squadproof=[x for x in candidates[i] if x["kind"]=="squad"]
            if not proof and not squadproof: continue
            value=row.get("Citizenship Country") or row.get("Citizenship")
            if not valid_country(value): continue
            # The stored column may contain a single primary citizenship. Split only explicit delimiters.
            nations=[x.strip() for x in re.split(r"[,;|]",value) if valid_country(x.strip())]
            if not nations: continue
            slug=row.get("player_slug")
            source=f"https://www.transfermarkt.com/{slug}/profil/spieler/{ext}" if slug and ext.isdigit() else f"https://github.com/salimt/football-datasets/blob/{SALIM_SHA}/{salim_path}"
            add(i,nations,source,proof or squadproof[0]["identityEvidence"],"citizenship",ext if ext.isdigit() else None)
except Exception as e: errors.append({"source":salim_path,"error":str(e)})
print("after larger profiles",len(candidates),flush=True)
# Dataset 4: explicit Wikidata citizenship for prior identity-linked English Wikipedia pages.
# Use the already archived career URL, exact birth date, and matching page title/aliases.
def batches(seq,n):
    for i in range(0,len(seq),n): yield seq[i:i+n]
wiki=defaultdict(set)
for i,p in targets.items():
    if candidates.get(i): continue
    for key in ("earlyCareer","clubCareer"):
        obj=p.get(key)
        src=obj.get("source","") if isinstance(obj,dict) else ""
        if src.startswith("https://en.wikipedia.org/wiki/"):
            title=urllib.parse.unquote(src.split("/wiki/",1)[1]).replace("_"," ").split("#")[0]
            wiki[title].add(i)
qidids=defaultdict(set)
for titles in batches(list(wiki),35):
    try:
        doc=jget("https://en.wikipedia.org/w/api.php",{"action":"query","prop":"pageprops","titles":"|".join(titles),"redirects":"1","format":"json","formatversion":"2"})
        query=doc.get("query",{})
        remap={x["from"]:x["to"] for x in query.get("normalized",[])+query.get("redirects",[])}
        for page in query.get("pages",[]):
            q=page.get("pageprops",{}).get("wikibase_item")
            if not q: continue
            for title in titles:
                cur=title
                for _ in range(3): cur=remap.get(cur,cur)
                if cur==page["title"]: qidids[q].update(wiki[title])
    except Exception as e: errors.append({"source":"Wikipedia pageprops","error":str(e)})
entity_claims={}
for qs in batches(list(qidids),35):
    try:
        doc=jget("https://www.wikidata.org/w/api.php",{"action":"wbgetentities","ids":"|".join(qs),"props":"claims|labels|aliases","languages":"en","format":"json"})
        entity_claims.update(doc.get("entities",{}))
    except Exception as e: errors.append({"source":"Wikidata player citizenship","error":str(e)})
def claim_values(entity,prop):
    rows=[x for x in entity.get("claims",{}).get(prop,[]) if x.get("rank")!="deprecated" and "datavalue" in x.get("mainsnak",{})]
    if any(x.get("rank")=="preferred" for x in rows): rows=[x for x in rows if x["rank"]=="preferred"]
    return [x["mainsnak"]["datavalue"]["value"] for x in rows]
wikicandidates=[]
countryids=set()
for q,ids in qidids.items():
    if len(ids)!=1 or q not in entity_claims: continue
    i=next(iter(ids)); p=targets[i]; ent=entity_claims[q]
    times={x.get("time","")[1:11] for x in claim_values(ent,"P569") if isinstance(x,dict) and x.get("precision",0)>=11}
    if p["born"] not in times: continue
    ns={norm(re.sub(r"\s*\([^)]*\)$","",ent.get("labels",{}).get("en",{}).get("value","")))}
    ns.update(norm(x.get("value")) for x in ent.get("aliases",{}).get("en",[]))
    if not ns&labels(p): continue
    cs=[x.get("id") for x in claim_values(ent,"P27") if isinstance(x,dict) and x.get("id")]
    if not cs: continue
    countryids.update(cs); wikicandidates.append((i,q,cs))
cn={}
for qs in batches(sorted(countryids),40):
    try:
        doc=jget("https://www.wikidata.org/w/api.php",{"action":"wbgetentities","ids":"|".join(qs),"props":"labels","languages":"en","format":"json"})
        for q,ent in doc.get("entities",{}).items():
            cn[q]=ent.get("labels",{}).get("en",{}).get("value")
    except Exception as e: errors.append({"source":"Wikidata country labels","error":str(e)})
for i,q,cs in wikicandidates:
    if all(cn.get(c) for c in cs):
        # Preserve historical country as reported rather than infer successor nationality.
        add(i,[cn[c] for c in cs],f"https://www.wikidata.org/wiki/{q}",["existing archived Wikipedia career link","exact birth date and name"],"wikidata")
print("after Wikidata",len(candidates),flush=True)
# Select only supported, non-conflicting matches, and preserve explicit multiple citizenships.
accepted={}
held={}
for i,p in targets.items():
    rows=candidates.get(i,[])
    if not rows:
        held[i]="no verified match in available batch sources"
        continue
    high=[x for x in rows if x["kind"]=="citizenship"]
    chosen=high or [x for x in rows if x["kind"]=="squad"] or [x for x in rows if x["kind"]=="wikidata"]
    extids={x.get("externalId") for x in high if x.get("externalId")}
    if len(extids)>1:
        held[i]="conflicting external identities"; continue
    sets={tuple(sorted(set(x["nationalities"]))) for x in chosen}
    largest=max(sets,key=lambda x:(len(x),x))
    if any(not set(s)<=set(largest) for s in sets):
        held[i]="conflicting nationality sources"; continue
    # If a primary nationality contradicts explicit citizenship, do not silently infer nationality.
    low=[x for x in rows if x["kind"]=="squad"]
    if high and any(not set(x["nationalities"])<=set(largest) for x in low):
        held[i]="citizenship and historical squad nationality differ"; continue
    hit=next(x for x in chosen if set(x["nationalities"])==set(largest))
    accepted[i]={k:v for k,v in hit.items() if k not in ("kind",)}
    accepted[i]["born"]=p["born"]
    accepted[i]["evidenceSources"]=sorted({x["source"] for x in chosen})
ext_bind=defaultdict(set)
for i,row in provenance.items():
    if row.get("externalId"): ext_bind[str(row["externalId"])].add(i)
for i,row in accepted.items():
    if row.get("externalId"): ext_bind[str(row["externalId"])].add(i)
for i,row in list(accepted.items()):
    if row.get("externalId") and len(ext_bind[str(row["externalId"])])!=1:
        held[i]="external identity already linked to another canonical ID"; del accepted[i]
provenance.update(accepted)
# Correct only the newly registered spelling where a canonical name already exists.
corrected=[]
i="world-zvjezdanmisimovic-1982-06-05"
if i in provenance and provenance[i].get("nationalities")==["Bosnia-Herzegovina"]:
    provenance[i]["nationalities"]=["Bosnia and Herzegovina"]; corrected.append(i)
assert all(provenance[i]==old_prov[i] for i in old_prov if i not in corrected)
save(ROOT/"player-nationalities.json",dict(sorted(provenance.items())))
audit={"status":"partial_verified_batch","baselineExplicitMissing":len(missing),"targeted":len(targets),"accepted":len(accepted),"corrected":corrected,"sourceCounts":dict(source_counts),"sourceErrors":errors,"registered":[{"id":i,"name":profiles[i]["nameOriginal"],**row} for i,row in sorted(accepted.items())],"unresolved":[{"id":i,"name":p["nameOriginal"],"born":p.get("born"),"teams":sorted({r.get("team") for r in p.get("records",[]) if r.get("team")}),"reason":held.get(i,"prior provenance exists or no birth date"),"status":"PENDING" if i not in held else "CONFLICT" if "conflict" in held[i] or "differ" in held[i] else "PENDING"} for i,p in missing.items() if i not in accepted]}
Path("audit/nationality-bulk-20261205.json").write_text(json.dumps(audit,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(json.dumps({k:v for k,v in audit.items() if k not in ("registered","unresolved","sourceErrors")},ensure_ascii=False),flush=True)
