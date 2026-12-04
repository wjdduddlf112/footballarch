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
# Historical performance club joins (not birthplace or national team).
try:
    path="datalake/transfermarkt/player_profiles/player_profiles.csv"
    rows_by_ext=defaultdict(list)
    for row in csvrows(get(f"https://raw.githubusercontent.com/salimt/football-datasets/{SALIM}/{path}")):
        ext=row.get("player_id","")
        date=dob(row.get("date_of_birth") or row.get("Date of birth"))
        ids=matches(source_names(row)|{norm(row.get("name_in_home_country"))},date)|{i for i in tmids[ext] if targets[i]["born"]==date}
        if len(ids)!=1 or not ext.isdigit(): continue
        i=next(iter(ids))
        val=row.get("citizenship") or row.get("Citizenship Country") or row.get("Citizenship")
        ns=nations(val)
        if ns: rows_by_ext[ext].append((i,row,ns))
    source_counts["historicalProfileCandidates"]=len(rows_by_ext)
    performance="datalake/transfermarkt/player_performances/player_performances.csv"
    raw=get(f"https://media.githubusercontent.com/media/salimt/football-datasets/{SALIM}/{performance}")
    if hashlib.sha256(raw).hexdigest()!="21eda6556654478fe986de8972d3b94aea6551ebcd74d5eb153b65edb53d132b": raise ValueError("LFS checksum mismatch")
    source_counts["historicalPerformanceBytes"]=len(raw)
    clubproof=defaultdict(set)
    for row in csvrows(raw):
        ext=row.get("player_id","")
        if ext in rows_by_ext:
            for i,_,_ in rows_by_ext[ext]:
                for c in teamproof(i,row.get("team_name") or row.get("club_name")): clubproof[(i,ext)].add(c)
    for ext,rows in rows_by_ext.items():
        for i,row,ns in rows:
            proof=sorted(clubproof[(i,ext)])
            if not proof: continue
            slug=row.get("player_slug")
            source=f"https://www.transfermarkt.com/{slug}/profil/spieler/{ext}" if slug else f"https://github.com/salimt/football-datasets/blob/{SALIM}/{path}"
            add(i,ns,source,proof,"citizenship",ext)
except Exception as e: errors.append({"source":"historical Transfermarkt performances","error":str(e)})
print("historical club-verified",len(candidates),flush=True)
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
tail=tail.replace("audit/nationality-bulk-20261205.json","audit/nationality-bulk3-20261205.json")
exec(compile(tail,"nationality-finalizer","exec"))
