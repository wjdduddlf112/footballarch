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
rp=defaultdict(set)
# Fifth pass: offline, revision-attributed historical club squad data.
# No further Wikidata API requests after its rate limit.
import tarfile, tempfile
import duckdb
release="data-1.38.1"
url=f"https://github.com/florentfougeres/OpenFootballBase-Data/releases/download/{release}/openfootballbase-data.tar.gz"
flagcountries=defaultdict(set)
for c in countries.values():
    if c.get("flag"): flagcountries[c["flag"].lower()].add(c["names"][0])
try:
    raw=get(url)
    source_counts["openFootballBaseBytes"]=len(raw)
    with tempfile.TemporaryDirectory() as tmp:
        paths=defaultdict(list)
        with tarfile.open(fileobj=io.BytesIO(raw),mode="r:gz") as archive:
            for member in archive.getmembers():
                if not member.isfile() or not member.name.endswith(".parquet"): continue
                parts=Path(member.name).parts
                if len(parts)<2 or parts[-2] not in ("squad","birth","player_profile"): continue
                category=parts[-2]
                out=Path(tmp)/category/Path(member.name).name
                out.parent.mkdir(exist_ok=True)
                with archive.extractfile(member) as f: out.write_bytes(f.read())
                paths[category].append(str(out))
        if not paths["squad"] or not paths["birth"]: raise ValueError("Expected parquet tables unavailable")
        conn=duckdb.connect(":memory:")
        birth={}
        for q,date,precision in conn.execute("SELECT player_qid,birth_date,precision FROM read_parquet(?)",[paths["birth"]]).fetchall():
            if precision==11 and q and dob(date): birth[q]=dob(date)
        fullname={}
        if paths["player_profile"]:
            for q,name,full in conn.execute("SELECT player_qid,player,full_name FROM read_parquet(?)",[paths["player_profile"]]).fetchall():
                if q: fullname[q]={norm(name),norm(full)}-{""}
        source_counts["openFootballBaseBirthRecords"]=len(birth)
        cursor=conn.execute("SELECT player_qid,player,club,nationality,nat_flag,source_lang,source_title,source_revid,season FROM read_parquet(?,union_by_name=true)",[paths["squad"]])
        while True:
            rows=cursor.fetchmany(5000)
            if not rows: break
            for q,name,club,nationality,flag,lang,title,revid,season in rows:
                if q not in birth: continue
                ids=matches({norm(name)}|fullname.get(q,set()),birth[q])|{i for i in rp.get(q,set()) if targets[i]["born"]==birth[q]}
                if len(ids)!=1: continue
                i=next(iter(ids)); proof=teamproof(i,club)
                if not proof or not nationality: continue
                explicit=country_map.get(norm(nationality))
                flagmatch=flagcountries.get(str(flag or "").lower(),set())
                if explicit and flagmatch and explicit not in flagmatch: continue
                ns=[explicit] if explicit else list(flagmatch) if len(flagmatch)==1 else []
                if not ns: continue
                source=f"https://{lang}.wikipedia.org/w/index.php?oldid={revid}" if lang and revid else f"https://github.com/florentfougeres/OpenFootballBase-Data/releases/tag/{release}"
                add(i,ns,source,[[proof[0],season,name]],"squad")
        source_counts["openFootballBaseSquadFiles"]=len(paths["squad"])
except Exception as e: errors.append({"source":"OpenFootballBase historical squads","error":str(e)})
print("offline squad matches",len([v for v in candidates.values() if v]),flush=True)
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
tail=tail.replace("audit/nationality-bulk-20261205.json","audit/nationality-bulk5-20261205.json")
exec(compile(tail,"nationality-finalizer","exec"))
