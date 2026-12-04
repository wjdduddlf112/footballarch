from pathlib import Path
original=Path("scripts/nationality-bulk-20261205.py").read_text()
exec(compile(original.split("# Dataset 1:",1)[0],"nationality-helper","exec"))
def batches(seq,n):
    for i in range(0,len(seq),n): yield seq[i:i+n]
def claims(e,p):
    return [x["mainsnak"]["datavalue"]["value"] for x in e.get("claims",{}).get(p,[]) if x.get("rank")!="deprecated" and "datavalue" in x.get("mainsnak",{})]
def qids(e,p):
    return {x["id"] for x in claims(e,p) if isinstance(x,dict) and "id" in x}
def teamproof(i,team):
    direct=team_match(i,team)
    stripped=re.sub(r"\b(?:men\W*s|national|football|soccer|team|association)\b"," ",str(team or ""),flags=re.I)
    if "national" in str(team).lower():
        n=country(stripped.strip())
        for rec in targets[i].get("records",[]):
            if norm(country(rec.get("team","")))==norm(n) and norm(n) in country_map: return [rec["team"]]
    if direct: return direct
    return sorted({r.get("team") for r in targets[i].get("records",[]) if r.get("team") and clubkeys(r["team"])&clubkeys(team)})
def nations(value):
    if not valid_country(value): return []
    if norm(value) in country_map: return [value]
    return [v.strip() for v in re.split(r"[,;|]",value) if valid_country(v.strip())]
REEP="0ec59faa5d81615b7a8200ae6121023a3bc14ce3"
SALIM="da9227e1f42baf74561324290dbf1ad2e3c00edd"
rp=defaultdict(set)
tmids=defaultdict(set)
try:
    base=f"https://raw.githubusercontent.com/withqwerty/reep/{REEP}/data/"
    aliases=defaultdict(set)
    for row in csvrows(get(base+"names.csv")):
        aliases[row.get("reep_id")].add(norm(row.get("alias")))
    for row in csvrows(get(base+"people.csv")):
        if row.get("type")!="player": continue
        ns={norm(row.get("name")),norm(row.get("full_name"))}|aliases[row.get("reep_id")]
        for i in matches(ns-{""},dob(row.get("date_of_birth"))):
            q=row.get("key_wikidata","")
            if re.fullmatch(r"Q\d+",q): rp[q].add(i)
            ext=row.get("key_transfermarkt","")
            if ext.isdigit(): tmids[ext].add(i)
    source_counts["reepCandidateQids"]=len(rp)
    source_counts["reepCandidateTMIds"]=len(tmids)
except Exception as e: errors.append({"source":"Reep","error":str(e)})
# Independent transfer dataset (explicit nationality, date of birth and both transfer clubs).
try:
    url="https://zenodo.org/records/17921143/files/football_transfers_dataset.csv?download=1"
    raw=get(url)
    source_counts["transferDatasetBytes"]=len(raw)
    for row in csvrows(raw):
        ext=row.get("player_id","")
        date=dob(row.get("date_of_birth"))
        ids=matches({norm(row.get("player_name")),norm(row.get("player_url_name"))},date)|{i for i in tmids[ext] if targets[i]["born"]==date}
        if len(ids)!=1: continue
        i=next(iter(ids))
        proof=sorted(set().union(*(set(teamproof(i,row.get(k))) for k in ("source_club","target_club","current_club","last_club"))))
        ns=nations(row.get("nationality"))
        if proof and ns: add(i,ns,"https://doi.org/10.5281/zenodo.17921143",proof,"citizenship",ext if ext.isdigit() else None)
except Exception as e: errors.append({"source":"Zenodo football transfers dataset","error":str(e)})
# Direct entity lookup for previously unmatched names, followed by exact date and team verification.
def lookup(i):
    p=targets[i]
    try:
        doc=jget("https://www.wikidata.org/w/api.php",{"action":"wbsearchentities","search":p["nameOriginal"],"language":"en","type":"item","limit":"8","format":"json"})
        return i,[x["id"] for x in doc.get("search",[]) if re.fullmatch(r"Q\d+",x.get("id",""))],None
    except Exception as e: return i,[],str(e)
with ThreadPoolExecutor(max_workers=4) as pool:
    for i,qs,err in pool.map(lookup,[i for i in targets if not candidates[i] and not any(i in ids for ids in rp.values())]):
        if err: errors.append({"source":"Wikidata name lookup","id":i,"error":err})
        for q in qs: rp[q].add(i)
source_counts["combinedWikidataCandidates"]=len(rp)
# Verify exact DOB, unique candidate, and club membership using structured Wikidata claims.
def entities(qs,props="claims|labels|aliases"):
    out={}
    for batch in batches(sorted(qs),35):
        try:
            doc=jget("https://www.wikidata.org/w/api.php",{"action":"wbgetentities","ids":"|".join(batch),"props":props,"languages":"en","format":"json"})
            out.update(doc.get("entities",{}))
        except Exception as e: errors.append({"source":"Wikidata entities","error":str(e)})
    return out
def enlabels(e):
    return [e.get("labels",{}).get("en",{}).get("value","")]+[x.get("value","") for x in e.get("aliases",{}).get("en",[])]
ents=entities({q for q,ids in rp.items() if len(ids)==1 and not candidates[next(iter(ids))]})
potential=[]
countryteams=set()
for q,e in ents.items():
    i=next(iter(rp[q])); p=targets[i]
    dates={v.get("time","")[1:11] for v in claims(e,"P569") if isinstance(v,dict) and v.get("precision",0)>=11}
    if p["born"] not in dates: continue
    cs=qids(e,"P27"); ts=qids(e,"P54")
    if cs and ts:
        potential.append((i,q,cs,ts));countryteams.update(cs|ts)
labels2=entities(countryteams,"labels|aliases")
for i,q,cs,ts in potential:
    proof=set()
    for t in ts:
        for name in enlabels(labels2.get(t,{})): proof.update(teamproof(i,name))
    if not proof: continue
    ns=[labels2.get(c,{}).get("labels",{}).get("en",{}).get("value") for c in sorted(cs)]
    if all(ns): add(i,ns,f"https://www.wikidata.org/wiki/{q}",sorted(proof),"wikidata")
print("total second-pass candidates",len([v for v in candidates.values() if v]),flush=True)
# Preserve first-pass unresolved source conflict rather than silently override it.
first=read(Path("audit/nationality-bulk-20261205.json"))
for row in first["unresolved"]:
    if row["status"]=="CONFLICT":
        candidates.pop(row["id"],None)
i="p-ed607ddd8a3c0b2aeafd"
if i in targets and targets[i]["born"]=="1996-08-12":
    add(i,["DR Congo","France"],"https://fr.wikipedia.org/wiki/Samuel_Moutoussamy",["explicit dual nationality, exact birth date, FC Nantes"],"citizenship","353403")
    add(i,["DR Congo"],"https://www.transfermarkt.co.uk/samuel-moutoussamy/profil/spieler/353403",["exact birth date, FC Nantes"],"citizenship","353403")
tail=original.split("# Select only supported, non-conflicting matches",1)[1].split("\n",1)[1]
tail=tail.replace("audit/nationality-bulk-20261205.json","audit/nationality-bulk4-20261205.json")
exec(compile(tail,"nationality-finalizer","exec"))
