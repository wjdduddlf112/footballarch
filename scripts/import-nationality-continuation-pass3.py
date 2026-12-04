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
# OpenFootballBase: explicit squad nationality, exact Wikidata DOB and club.
# Source facts only, attribution retained with source page revision and release.
import duckdb, tarfile
with tempfile.TemporaryDirectory() as tmp:
    tmp=pathlib.Path(tmp)
    try:
        url="https://github.com/florentfougeres/OpenFootballBase-Data/releases/download/data-1.38.1/openfootballbase-data.tar.gz"
        path=tmp/"ofb.tar.gz"
        fetch(url,path,180)
        source_meta["openfootballbase"]={"source":url,"sha256":hashlib.file_digest(path.open("rb"),"sha256").hexdigest(),"license":"CC BY-SA 4.0 (Wikipedia); CC0 (Wikidata)"}
        with tarfile.open(path) as tar:
            for member in tar.getmembers():
                if member.isfile() and member.name.endswith(".parquet") and not member.name.startswith("/") and ".." not in pathlib.PurePosixPath(member.name).parts:
                    tar.extract(member,tmp,filter="data")
        def parquet(table):
            return sorted(str(p) for p in tmp.rglob("*.parquet") if p.parent.name==table)
        con=duckdb.connect()
        def data(table,cols="*"):
            paths=parquet(table)
            if not paths: raise ValueError("No parquet table "+table)
            cur=con.execute("select "+cols+" from read_parquet(?, union_by_name=true)",[paths])
            headers=[c[0] for c in cur.description]
            return (dict(zip(headers,r)) for r in cur.fetchall())
        dates={r["player_qid"]:str(r["birth_date"])[:10] for r in data("birth") if r["precision"]==11}
        variants=collections.defaultdict(set)
        for r in data("entity_wiki"):
            if r.get("qid") in dates: variants[r["qid"]].add(re.sub(r"\s*\([^)]*\)$","",r["title"] or ""))
        flags={}
        for r in data("country"):
            n=country(r.get("name_en"))
            if n:
                flags[r.get("flag")]=n
                for k in (r.get("code"),r.get("name_fr"),r.get("name_en")):
                    if k: nationmap[norm(k)]=n
        flags.update({"gb-eng":"England","gb-sct":"Scotland","gb-wls":"Wales","gb-nir":"Northern Ireland","eng":"England","sco":"Scotland","wal":"Wales","nir":"Northern Ireland"})
        found=collections.defaultdict(set)
        club_evidence=collections.defaultdict(list)
        for r in data("squad"):
            q=r.get("player_qid")
            born=dates.get(q)
            if not born: continue
            id_=identity([r["player"],*variants[q]],born)
            if not id_ or not club_ok(id_,r.get("club")): continue
            found[id_].add(q)
            club_evidence[id_].append(r)
        # Career supplies club identity when squad data is absent, but not citizenship.
        for r in data("career"):
            q=r.get("player_qid")
            born=dates.get(q)
            if not born: continue
            id_=identity([r["player"],*variants[q]],born)
            if id_ and club_ok(id_,r.get("club_name")):
                found[id_].add(q)
        for id_,rs in club_evidence.items():
            if len(found[id_])!=1: continue
            for r in rs:
                n=country(r.get("nationality")) or flags.get(r.get("nat_flag"))
                lang=r.get("source_lang")
                rev=r.get("source_revid")
                if n and lang and rev and lang in {"en","fr","de","es","it","pt","nl","tr","ru","pl","uk","el","cs","sv","da","no","hr","sr","ro","hu","bg","sk","fi","is","he","ar"}:
                    add(id_,n,f"https://{lang}.wikipedia.org/w/index.php?oldid={rev}","OpenFootballBase squad nationality",{"name":r["player"],"born":dates[r["player_qid"]],"qid":r["player_qid"],"club":r["club"],"season":r["season"],"rawNationality":r["nationality"],"sourceTitle":r["source_title"]})
        # Use the frozen Reep nationality field only where OFB independently
        # corroborates the exact QID, club, name and full birth date.
        ref="0ec59faa5d81615b7a8200ae6121023a3bc14ce3"
        rp=tmp/"people.csv"
        fetch(f"https://raw.githubusercontent.com/withqwerty/reep/{ref}/data/people.csv",rp)
        source_meta["reep"]={"source":f"https://github.com/withqwerty/reep/blob/{ref}/data/people.csv","sha256":hashlib.file_digest(rp.open("rb"),"sha256").hexdigest()}
        with rp.open(encoding="utf-8-sig",newline="") as stream:
            for line,r in enumerate(csv.DictReader(stream),2):
                if r.get("type")!="player": continue
                born=r.get("date_of_birth")
                id_=identity([r.get("name"),r.get("full_name")],born)
                q=r.get("key_wikidata")
                if not id_ or found.get(id_)!={q} or dates.get(q)!=born: continue
                n=country(r.get("nationality"))
                if n and not ev[id_]:
                    add(id_,n,f"https://github.com/withqwerty/reep/blob/{ref}/data/people.csv#L{line}","Reep recorded nationality, corroborated identity",{"name":r["name"],"born":born,"qid":q,"rawNationality":r["nationality"],"corroboration":url})
    except Exception as e: errors.append({"provider":"OpenFootballBase / Reep","error":str(e)})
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
write(A/"nationality-20261204-continuation-pass3.json",{"status":"partial_bulk_research","sourceMetadata":source_meta,"sourceErrors":errors,"playerCounts":{"total":len(profiles),"before":len(profiles)-len(targets),"targeted":len(targets),"accepted":len(accepted),"remaining":len(held)},"accepted":accepted,"held":held,"managerCounts":{"total":len(managers),"remaining":sum(not m.get("nationalities") for m in managers.values())},"limitations":["Bulk search is not an individual investigation of all remaining entries.","Primary football nationality sources are not exhaustive citizenship records.","Existing birth countries, evaluations and portraits are unchanged."]},True)
print("NATIONALITY_RESULT",json.dumps({"targets":len(targets),"accepted":len(accepted),"held":len(held),"errors":errors[:10],"sources":source_meta},ensure_ascii=False))
