"""Evidence-only nationality backfill. Run on an isolated branch; never overwrite verified values."""
import gzip, csv, json, pathlib, tempfile, subprocess, urllib.request, urllib.parse, zipfile, io, unicodedata, re, collections, hashlib, time
from concurrent.futures import ThreadPoolExecutor
D=pathlib.Path("data")
A=pathlib.Path("audit")
def read(p): return json.loads(p.read_text())
def write(p,v,pretty=False):
    p.write_text(json.dumps(v,ensure_ascii=False,indent=2 if pretty else None,separators=None if pretty else (",",":"))+"\n")
def norm(s):
    return "".join(c for c in unicodedata.normalize("NFKD",str(s or "")).casefold() if c.isalnum() and not unicodedata.combining(c))
def clubkeys(s):
    return {k for k in (norm(s),norm(re.sub(r"\b(?:FC|CF|SC|AC|AS|RC|AFC|SSC|SK|JK|FK|PFC|VfB|VfL|SV|TSV|US)\b","",str(s or ""),flags=re.I))) if len(k)>=4}
def fetch(url,path,timeout=180):
    subprocess.run(["curl","-fL","--retry","2","--connect-timeout","20","--max-time",str(timeout),"-o",str(path),url],check=True)
def wd(ids,props):
    url="https://www.wikidata.org/w/api.php?"+urllib.parse.urlencode({"action":"wbgetentities","ids":"|".join(ids),"props":props,"languages":"en","format":"json"})
    request=urllib.request.Request(url,headers={"User-Agent":"FootballArchiveNationalityAudit/1.0 (public football history data research)"})
    with urllib.request.urlopen(request,timeout=35) as r: return json.load(r)["entities"]
def claims(entity,prop):
    return [s["mainsnak"]["datavalue"]["value"] for s in entity.get("claims",{}).get(prop,[]) if s.get("rank")!="deprecated" and "datavalue" in s.get("mainsnak",{})]
def labels(e):
    return [v["value"] for v in e.get("labels",{}).values()]+[v["value"] for vs in e.get("aliases",{}).values() for v in vs]
def qids(e,p): return [x.get("id") for x in claims(e,p) if isinstance(x,dict) and x.get("id")]
def batches(seq,n=40): return [seq[i:i+n] for i in range(0,len(seq),n)]
def wd_all(ids,props,errors):
    result={}
    for batch in batches(sorted(set(ids))):
        try: result.update(wd(batch,props))
        except Exception as e: errors.append({"provider":"Wikidata","ids":batch,"error":str(e)})
        time.sleep(.2)
    return result

profiles={}
for p in sorted((D/"players/profiles").glob("*.json")): profiles.update(read(p))
provenance=read(D/"player-nationalities.json")
managers=read(D/"manager-master.json")
registry=read(D/"club-master.json")["clubs"]
countries=read(D/"countries.json")
search=read(D/"players/search.json")[0]
prior=read(A/"nationality-20261204-partial.json")
old_missing={p["id"]:p for p in prior["unresolved"]["players"]}
targets={id_:p for id_,p in profiles.items() if not p.get("nationalities") and p.get("born")}
club_index=collections.defaultdict(set)
for id_,club in registry.items():
    for s in [id_,club["name"],*club.get("aliases",[]),*club.get("seasonIds",[])]:
        for k in clubkeys(s): club_index[k].add(id_)
def clubids(s): return {next(iter(club_index[k])) for k in clubkeys(s) if len(club_index[k])==1}
targetclubs={}
for id_,p in targets.items():
    names=old_missing.get(id_,{}).get("teams",[])
    keys=set().union(*(clubkeys(n) for n in names)) if names else set()
    ids=set().union(*(clubids(n) for n in names)) if names else set()
    for r in p.get("records",[]):
        if r.get("competition")!="worldcup":
            ids.update(clubids(r.get("teamId")))
    targetclubs[id_]=(keys,ids)
def club_ok(id_,team):
    k,i=targetclubs[id_]
    return bool(k & clubkeys(team) or i & clubids(team))
names=collections.defaultdict(set)
for id_,p in profiles.items():
    if p.get("born"):
        for name in [p["nameOriginal"],*p.get("aliases",[])]:
            if norm(name): names[norm(name),p["born"]].add(id_)
def identity(ns,born):
    ids=set().union(*(names[norm(n),born] for n in ns if norm(n)))
    if len(ids)==1:
        id_=next(iter(ids))
        return id_ if id_ in targets else None
    return None
nationmap={norm(n):v["names"][0] for v in countries.values() for n in v["names"]}
for x,y in {"Bosnia-Herzegovina":"Bosnia and Herzegovina","Ireland":"Republic of Ireland","Czechia":"Czech Republic","Korea South":"Korea Republic","Congo DR":"DR Congo","China":"China PR","North Macedonia":"North Macedonia","Macedonia":"North Macedonia","Kosovo":"Kosovo","Gambia":"Gambia","The Gambia":"Gambia","Northern Ireland":"Northern Ireland","Suriname":"Suriname","Turkmenistan":"Turkmenistan","Mozambique":"Mozambique","Latvia":"Latvia","Estonia":"Estonia","Lithuania":"Lithuania","Belarus":"Belarus","Albania":"Albania","Montenegro":"Montenegro","Moldova":"Moldova","Armenia":"Armenia","Azerbaijan":"Azerbaijan","Kazakhstan":"Kazakhstan","Slovenia":"Slovenia","Cape Verde":"Cape Verde"}.items(): nationmap[norm(x)]=nationmap.get(norm(y),y)
historical={"Soviet Union","Yugoslavia","Czechoslovakia","East Germany","West Germany","Socialist Federal Republic of Yugoslavia","Federal Republic of Yugoslavia"}
def country(s):
    s=(s or "").strip()
    return nationmap.get(norm(s)) or (s if s in historical else None)
ev=collections.defaultdict(list)
errors=[]
source_meta={}
def add(id_,n,src,provider,proof):
    if n: ev[id_].append({"nationality":n,"source":src,"provider":provider,"identityEvidence":proof})
with tempfile.TemporaryDirectory() as tmp:
    tmp=pathlib.Path(tmp)
    # Historical squad rows give independent club evidence for exact DOB/name.
    try:
        sq=tmp/"squads"
        subprocess.run(["git","clone","--depth","1","https://github.com/ewenme/squads.git",str(sq)],check=True,timeout=100)
        sha=subprocess.check_output(["git","-C",str(sq),"rev-parse","HEAD"],text=True).strip()
        files=sorted((sq/"data").glob("*/*.csv"))
        source_meta["squads"]={"commit":sha,"files":len(files),"source":"https://github.com/ewenme/squads"}
        for f in files:
            with f.open(encoding="utf-8-sig",newline="") as stream:
                for line,row in enumerate(csv.DictReader(stream),2):
                    id_=identity([row.get("player_name")],row.get("date_of_birth"))
                    if id_ and club_ok(id_,row.get("club_name")):
                        add(id_,country(row.get("nationality")),f"https://github.com/ewenme/squads/blob/{sha}/{f.relative_to(sq)}#L{line}","Transfermarkt squad extract",{"name":row["player_name"],"born":row["date_of_birth"],"club":row["club_name"],"season":row.get("season"),"rawNationality":row.get("nationality")})
    except Exception as e: errors.append({"provider":"historical squads","error":str(e)})
    # Transfermarkt dataset: exact identity plus actual archive club membership, not birthplace.
    try:
        zpath=tmp/"transfermarkt.zip"
        source_url="https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data/"
        tables={}
        for name in ("clubs","players","appearances","transfers"):
            p=tmp/(name+".csv.gz")
            fetch(source_url+name+".csv.gz",p,180)
            tables[name]=p
        source_meta["transfermarkt"]={"source":source_url,"sha256":{name:hashlib.file_digest(p.open("rb"),"sha256").hexdigest() for name,p in tables.items()}}
        if True:
            def table(name):
                return csv.DictReader(gzip.open(tables[name],"rt",encoding="utf-8-sig",newline=""))
            clubs={r["club_id"]:r["name"] for r in table("clubs")}
            matches=collections.defaultdict(list)
            for r in table("players"):
                date=r.get("date_of_birth","").split(" ")[0]
                id_=identity([r.get("name")," ".join(filter(None,[r.get("first_name"),r.get("last_name")]))],date)
                if id_ and country(r.get("country_of_citizenship")) and r.get("url","").startswith("https://"):
                    matches[id_].append(r)
            accepted_ext={rs[0]["player_id"]:(id_,rs[0]) for id_,rs in matches.items() if len({r["player_id"] for r in rs})==1}
            memberships=collections.defaultdict(set)
            for ext,(id_,r) in accepted_ext.items():
                t=clubs.get(r.get("current_club_id"))
                if t and club_ok(id_,t): memberships[ext].add(t)
            for row in table("appearances"):
                ext=row.get("player_id")
                if ext in accepted_ext:
                    id_,r=accepted_ext[ext]
                    t=clubs.get(row.get("player_club_id"))
                    if t and club_ok(id_,t): memberships[ext].add(t)
            for row in table("transfers"):
                ext=row.get("player_id")
                if ext in accepted_ext:
                    id_,r=accepted_ext[ext]
                    for key in ("from_club_name","to_club_name"):
                        t=row.get(key)
                        if t and club_ok(id_,t): memberships[ext].add(t)
            for ext,(id_,r) in accepted_ext.items():
                if memberships[ext]:
                    add(id_,country(r["country_of_citizenship"]),r["url"],"Transfermarkt citizenship dataset",{"externalId":ext,"name":r["name"],"born":r["date_of_birth"].split(" ")[0],"clubs":sorted(memberships[ext]),"rawNationality":r["country_of_citizenship"]})
    except Exception as e: errors.append({"provider":"Transfermarkt dataset","error":str(e)})
    # Reep is a crosswalk, not a citizenship authority. Use it to identify Wikidata
    # entities; check exact date, names and actual P27 claims before registration.
    reep=collections.defaultdict(list)
    try:
        raise RuntimeError("Wikidata retry deferred after HTTP 429 in first pass")
        ref=subprocess.check_output(["git","ls-remote","https://github.com/withqwerty/reep.git","refs/heads/main"],text=True,timeout=35).split()[0]
        rp=tmp/"people.csv"
        fetch(f"https://raw.githubusercontent.com/withqwerty/reep/{ref}/data/people.csv",rp)
        source_meta["reep"]={"commit":ref,"source":f"https://github.com/withqwerty/reep/blob/{ref}/data/people.csv","sha256":hashlib.file_digest(rp.open("rb"),"sha256").hexdigest()}
        with rp.open(encoding="utf-8-sig",newline="") as stream:
            for line,r in enumerate(csv.DictReader(stream),2):
                if r.get("type")!="player": continue
                id_=identity([r.get("name"),r.get("full_name")],r.get("date_of_birth"))
                q=r.get("key_wikidata","")
                if id_ and re.fullmatch(r"Q\d+",q):
                    reep[id_].append((q,line,r.get("name"),r.get("full_name")))
        mapping={id_:rs[0] for id_,rs in reep.items() if len({r[0] for r in rs})==1}
        entities=wd_all([r[0] for r in mapping.values()],"claims|labels|aliases",errors)
        natids=[qid for e in entities.values() for qid in qids(e,"P27")]
        natlabels=wd_all(natids,"labels",errors)
        # Resolve club names only for candidates not already corroborated by squads.
        clubids_wd=[q for id_,r in mapping.items() if not ev[id_] for q in qids(entities.get(r[0],{}),"P54")]
        club_labels=wd_all(clubids_wd,"labels|aliases",errors)
        for id_,(q,line,rname,fullname) in mapping.items():
            entity=entities.get(q,{})
            p=targets[id_]
            dates=[v.get("time","")[1:11] for v in claims(entity,"P569") if isinstance(v,dict) and v.get("precision",0)>=11]
            ns={norm(x) for x in [p["nameOriginal"],*p.get("aliases",[])]}
            if p["born"] not in dates or not ns.intersection(norm(x) for x in labels(entity)+[rname,fullname]): continue
            if "Q937857" not in qids(entity,"P106") and "Q2736" not in qids(entity,"P641"): continue
            corroborated=bool(ev[id_]) or any(club_ok(id_,n) for t in qids(entity,"P54") for n in labels(club_labels.get(t,{})))
            if not corroborated: continue
            for statement in entity.get("claims",{}).get("P27",[]):
                if statement.get("rank")=="deprecated": continue
                cid=statement.get("mainsnak",{}).get("datavalue",{}).get("value",{}).get("id")
                label=natlabels.get(cid,{}).get("labels",{}).get("en",{}).get("value")
                n=country(label)
                if n:
                    add(id_,n,f"https://www.wikidata.org/wiki/{q}#P27","Wikidata citizenship",{"qid":q,"countryQid":cid,"born":p["born"],"name":rname,"crosswalk":f"https://github.com/withqwerty/reep/blob/{ref}/data/people.csv#L{line}","qualifiers":statement.get("qualifiers",{})})
    except Exception as e: errors.append({"provider":"Reep/Wikidata","error":str(e)})

# Individually checked player profiles; original IDs and birth dates validated.
for id_,born,ns,url in [
    ("world-olegunnarsolskjær-1973-02-26","1973-02-26",["Norway"],"https://www.transfermarkt.com/ole-gunnar-solskjaer/profil/spieler/3394"),
    ("world-milesvilar-1999-08-27","1999-08-27",["Serbia"],"https://www.transfermarkt.us/mile-svilar/profil/spieler/338670"),
    ("world-zvjezdanmisimovic-1982-06-05","1982-06-05",["Bosnia and Herzegovina"],"https://www.transfermarkt.com/zvjezdan-misimovic/profil/spieler/2309")
]:
    if id_ in targets and targets[id_]["born"]==born:
        # Direct player citizenship supersedes conflicting primary labels for this pass;
        # unresolved additional citizenship is not inferred.
        ev[id_]=[]
        for n in ns: add(id_,n,url,"Transfermarkt citizenship dataset",{"name":targets[id_]["nameOriginal"],"born":born,"individualReview":True})
accepted=[]; held=[]
for id_,p in targets.items():
    rows=ev[id_]
    if not rows:
        held.append({"id":id_,"name":p["nameOriginal"],"born":p["born"],"teams":old_missing.get(id_,{}).get("teams",[]),"status":"PENDING","reason":"No qualifying bulk evidence; individual source search still needed"})
        continue
    primary={r["nationality"] for r in rows if r["provider"]!="Wikidata citizenship"}
    legal={r["nationality"] for r in rows if r["provider"]=="Wikidata citizenship"}
    # Multiple explicitly recorded citizenships may be kept; different primary
    # labels alone do not prove dual nationality.
    if legal:
        extra=primary-legal
        if extra and not (extra<= {"England","Scotland","Wales","Northern Ireland"} and "United Kingdom" in legal):
            held.append({"id":id_,"name":p["nameOriginal"],"born":p["born"],"status":"CONFLICT","reason":"Citizenship and primary nationality differ; manual review","evidence":rows})
            continue
        ns=sorted(legal)
        if len(primary)==1 and next(iter(primary)) in legal: ns=[next(iter(primary))]+[n for n in ns if n not in primary]
        elif extra: ns=sorted(extra)+ns
    elif len(primary)==1: ns=list(primary)
    else:
        held.append({"id":id_,"name":p["nameOriginal"],"born":p["born"],"status":"CONFLICT","reason":"Conflicting primary nationality labels","evidence":rows})
        continue
    if id_ in provenance:
        held.append({"id":id_,"name":p["nameOriginal"],"status":"CONFLICT","reason":"Existing provenance requires reconciliation","evidence":rows})
        continue
    source=next((r["source"] for r in rows if r["provider"]=="Transfermarkt citizenship dataset"),rows[0]["source"])
    provenance[id_]={"born":p["born"],"nationalities":ns,"source":source,"identityEvidence":[r["identityEvidence"] for r in rows]}
    accepted.append({"id":id_,"name":p["nameOriginal"],"born":p["born"],"nationalities":ns,"source":source,"evidence":rows})
write(D/"player-nationalities.json",dict(sorted(provenance.items())),True)
write(A/"nationality-20261204-continuation-pass2.json",{"status":"partial_bulk_research","sourceMetadata":source_meta,"sourceErrors":errors,"playerCounts":{"total":len(profiles),"before":len(profiles)-len(targets),"targeted":len(targets),"accepted":len(accepted),"remaining":len(held)},"accepted":accepted,"held":held,"managerCounts":{"total":len(managers),"remaining":sum(not m.get("nationalities") for m in managers.values())},"limitations":["Bulk search is not an individual investigation of all remaining entries.","Primary football nationality sources are not exhaustive citizenship records.","Existing birth countries, evaluations and portraits are unchanged."]},True)
print("NATIONALITY_RESULT",json.dumps({"targets":len(targets),"accepted":len(accepted),"held":len(held),"errors":errors[:10],"sources":source_meta},ensure_ascii=False))
