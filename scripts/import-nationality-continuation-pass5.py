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
# Targeted identity corroboration from historical football squads, open player
# country lists, and the frozen Reep entity register.
import datetime
def tokenkey(s):
    return "".join(sorted(norm(x) for x in re.split(r"[^\w]+",s or "") if norm(x)))
ordered_names=collections.defaultdict(set)
for id_,p in profiles.items():
    if p.get("born"):
        for n in [p["nameOriginal"],*p.get("aliases",[])]:
            if isinstance(n,str) and len(re.split(r"[^\w]+",n))>1: ordered_names[tokenkey(n),p["born"]].add(id_)
def broad_identity(ns,born):
    ns=[n for n in ns if isinstance(n,str) and n]
    ids=set().union(*(names[norm(n),born] for n in ns),*(ordered_names[tokenkey(n),born] for n in ns))
    return next(iter(ids)) if len(ids)==1 and next(iter(ids)) in targets else None
nationmap.update({norm(x):y for x,y in {"Liberia":"Liberia","Kenya":"Kenya","Jamaica":"Jamaica","Libya":"Libya","Gabon":"Gabon","Namibia":"Namibia","Honduras":"Honduras","Bolivia":"Bolivia","Venezuela":"Venezuela","Armenia":"Armenia","Zimbabwe":"Zimbabwe","Albania":"Albania","Moldova":"Moldova","Montenegro":"Montenegro","Bosnia":"Bosnia and Herzegovina","DR Congo":"DR Congo","Congo-Kinshasa":"DR Congo","Congo-Brazzaville":"Republic of the Congo","Greece":"Greece","North Macedonia":"North Macedonia","Democratic Republic of the Congo":"DR Congo"}.items()})
def parse_dob(raw):
    raw=(raw or "").strip()
    for fmt in ("%d-%m-%Y","%d/%m/%Y","%d.%m.%Y","%Y-%m-%d","%d-%m-%y","%d/%m/%y","%d.%m.%y","%d %b %Y","%d %B %Y"):
        try: return datetime.datetime.strptime(raw,fmt).date().isoformat()
        except ValueError: pass
    return None
with tempfile.TemporaryDirectory() as tmp:
    tmp=pathlib.Path(tmp)
    try:
        ref="0ec59faa5d81615b7a8200ae6121023a3bc14ce3"
        rp=tmp/"people.csv"
        fetch(f"https://raw.githubusercontent.com/withqwerty/reep/{ref}/data/people.csv",rp)
        source_meta["reep"]={"source":f"https://github.com/withqwerty/reep/blob/{ref}/data/people.csv","sha256":hashlib.file_digest(rp.open("rb"),"sha256").hexdigest()}
        cross=collections.defaultdict(list)
        with rp.open(encoding="utf-8-sig",newline="") as stream:
            for line,r in enumerate(csv.DictReader(stream),2):
                if r.get("type")!="player": continue
                born=r.get("date_of_birth")
                id_=broad_identity([r.get("name"),r.get("full_name")],born)
                if id_ and country(r.get("nationality")):
                    cross[id_].append((line,r))
        # Country directories are corroborating evidence only. No citizenship
        # inference from country of birth or club location.
        of=tmp/"openplayers"
        subprocess.run(["git","clone","--depth","1","https://github.com/openfootball/players.git",str(of)],check=True,timeout=100)
        ofsha=subprocess.check_output(["git","-C",str(of),"rev-parse","HEAD"],text=True).strip()
        source_meta["openplayers"]={"commit":ofsha,"source":"https://github.com/openfootball/players"}
        corroboration=collections.defaultdict(list)
        for f in of.rglob("*.players.txt"):
            current=None
            for l,line in enumerate(f.read_text(errors="replace").splitlines(),1):
                if re.match(r"^=\s+[^=]",line): current=country(line.lstrip("= ").strip())
                if not current: continue
                m=re.search(r"\bb\.\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})",line)
                if not m: continue
                id_=broad_identity([line.split(",")[0].strip()],parse_dob(m.group(1)))
                if id_: corroboration[id_].append((current,f"https://github.com/openfootball/players/blob/{ofsha}/{f.relative_to(of)}#L{l}"))
        # Actual squad membership is independent identity evidence even in
        # historical files without an explicit nationality column.
        sq=tmp/"footballsquads"
        subprocess.run(["git","clone","--depth","1","https://github.com/footballcsv/cache.footballsquads.git",str(sq)],check=True,timeout=150)
        sqsha=subprocess.check_output(["git","-C",str(sq),"rev-parse","HEAD"],text=True).strip()
        source_meta["footballsquads"]={"commit":sqsha,"source":"https://github.com/footballcsv/cache.footballsquads"}
        clubproof=collections.defaultdict(list)
        for f in sq.rglob("*.txt"):
            club=None; header=None
            for l,line in enumerate(f.read_text(errors="replace").splitlines(),1):
                if re.match(r"^=\s+[^=]",line):
                    club=line.lstrip("= ").split(" - ")[0].strip()
                    continue
                if line.startswith("Number,") or line.startswith("Name,"):
                    header=[x.strip() for x in line.split(",")]
                    continue
                if not club or not header: continue
                cells=[x.strip() for x in line.split(",")]
                if len(cells)!=len(header): continue
                row=dict(zip(header,cells))
                born=parse_dob(row.get("Date of Birth"))
                if not born: continue
                name=row.get("Name")
                id_=broad_identity([name],born)
                if not id_ or not club_ok(id_,club): continue
                src=f"https://github.com/footballcsv/cache.footballsquads/blob/{sqsha}/{f.relative_to(sq)}#L{l}"
                clubproof[id_].append({"name":name,"born":born,"club":club,"source":src})
                n=country(row.get("Nat") or row.get("Nationality"))
                if n: add(id_,n,src,"FootballSquads explicit squad nationality",clubproof[id_][-1])
        for id_,rs in cross.items():
            ids={r.get("reep_id") for _,r in rs}
            ns={country(r.get("nationality")) for _,r in rs}
            if len(ids)!=1 or len(ns)!=1: continue
            line,r=rs[0]
            n=next(iter(ns))
            national=[country(x) for x in targets[id_].get("nationalTeams",[])]
            corroborating=[u for cn,u in corroboration[id_] if cn==n]
            if not clubproof[id_] and not corroborating and n not in national: continue
            if n=="United Kingdom" and any(x in {"England","Scotland","Wales","Northern Ireland"} for x in national): continue
            add(id_,n,f"https://github.com/withqwerty/reep/blob/{ref}/data/people.csv#L{line}","Reep explicit nationality with independent identity corroboration",{"name":r["name"],"born":r["date_of_birth"],"reepId":r.get("reep_id"),"qid":r.get("key_wikidata"),"transfermarktId":r.get("key_transfermarkt"),"rawNationality":r["nationality"],"clubEvidence":clubproof[id_][:5],"countryDirectoryEvidence":corroborating,"archiveNationalTeams":targets[id_].get("nationalTeams",[])})
    except Exception as e: errors.append({"provider":"Reep and historical identity corroboration","error":str(e)})
# Explicit individual profile research, keyed by unique exact original name
# and date, never by nationality of birthplace or club.
for name,born,n,url in [
    ("Erwin Sánchez","1969-10-19","Bolivia","https://www.transfermarkt.com/erwin-sanchez/profil/spieler/16886"),
    ("Kehinde Fatai","1990-02-19","Nigeria","https://www.transfermarkt.com/kehinde-fatai/profil/spieler/73951"),
    ("Bradley Smith","1994-04-09","Australia","https://www.transfermarkt.com/brad-smith/profil/spieler/175745"),
    ("Samuel Moutoussamy","1996-08-12","DR Congo","https://www.transfermarkt.co.uk/samuel-moutoussamy/profil/spieler/353403"),
    ("George Weah","1966-10-01","Liberia","https://www.transfermarkt.co.uk/george-weah/profil/spieler/8542"),
    ("Marc-Vivien Foé","1975-05-01","Cameroon","https://www.transfermarkt.com/marc-vivien-foe/leistungsdaten/spieler/3889")
]:
    id_=broad_identity([name],born)
    if id_:
        ev[id_]=[]
        add(id_,n,url,"Direct Transfermarkt citizenship review",{"name":name,"born":born,"individualReview":True})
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
write(A/"nationality-20261204-continuation-pass5.json",{"status":"partial_bulk_research","sourceMetadata":source_meta,"sourceErrors":errors,"playerCounts":{"total":len(profiles),"before":len(profiles)-len(targets),"targeted":len(targets),"accepted":len(accepted),"remaining":len(held)},"accepted":accepted,"held":held,"managerCounts":{"total":len(managers),"remaining":sum(not m.get("nationalities") for m in managers.values())},"limitations":["Bulk search is not an individual investigation of all remaining entries.","Primary football nationality sources are not exhaustive citizenship records.","Existing birth countries, evaluations and portraits are unchanged."]},True)
print("NATIONALITY_RESULT",json.dumps({"targets":len(targets),"accepted":len(accepted),"held":len(held),"errors":errors[:10],"sources":source_meta},ensure_ascii=False))
