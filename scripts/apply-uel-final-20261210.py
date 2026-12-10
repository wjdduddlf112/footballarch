import copy, json, pathlib, re, subprocess, unicodedata, collections, os
from pathlib import Path
def git(*a): return subprocess.check_output(["git",*a],text=True).strip()
def run(*a): subprocess.run(a,check=True)
def load(p): return json.loads(Path(p).read_text())
def save(p,d): Path(p).parent.mkdir(parents=True,exist_ok=True);Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+"\n")
def at(ref,p): return json.loads(git("show",ref+":"+p))
def blob(ref,p): return git("rev-parse",ref+":"+p)
def check(b,msg):
    if not b: raise ValueError(msg)
def norm(n): return re.sub(r"[^a-z0-9]","",unicodedata.normalize("NFKD",n or "").encode("ascii","ignore").decode().lower())
def eligible(p): return not re.match(r"^(not_eligible|ineligible)",str(p.get("eligibilityStatus","")))
def key(m): return (m["id"],m["team"])
def fields(p): return [p.get("position"),p.get("tier"),p.get("rank")]
def read_source(ref,k):
    p="audit/evaluation-inbox/"+k+".json"
    q=at(ref,p)
    check(q.get("schema")=="football-archive-evaluation-v1","schema")
    check(q["competition"]+"-"+q["season"]==k,"identity")
    check(q["status"]=="COMPLETE" and re.search(r"(?im)^STATUS:\s*COMPLETE\b",q["patch"]),"completion")
    return q,blob(ref,p)
root=load("audit/uel-final-pinned-input-20261210.json")
selected=os.environ["EVAL_SEASON"]
root["seasons"]={selected:root["seasons"][selected]}
main=root["main"]
check(git("rev-parse","origin/main")==main,"main advanced; rebase/revalidate required")
report={"main":main,"existing":{},"applied":{},"held":{}}
for r in root["snapshot"]:
    k=r["branch"].split("/",1)[1]
    if k.startswith("uel-") and k[4:] in root["seasons"]: continue
    try:
        source,sha=read_source(r["commit"],k)
        rec=load("audit/evaluation-applied/"+k+".json")
        check(rec.get("schema")=="football-archive-applied-v1" and rec.get("status")=="APPLIED","receipt schema/status")
        check(rec["sourceBlobSha"]==sha,"new or divergent source; do not overwrite")
        check(rec["competition"]+"-"+rec["season"]==k,"receipt identity")
        report["existing"][k]={"sourceBlobSha":sha,"sourceCommitSha":r["commit"],"status":"matching_receipt"}
    except Exception as e: report["held"][k]=str(e)

central=load("data/manager-assessments.json")
original_central=copy.deepcopy(central)
world=load("data/world-index.json")
original_world=copy.deepcopy(world)
master=load("data/manager-master.json")
player_master=load("data/player-master.json")
tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"]
top_tiers=set(tiers[:4])
slots={"RWB":"RB","LWB":"LB","CB1":"CB","CB2":"CB","CB-L":"CB","CB-R":"CB","RCB":"CB","LCB":"CB","RM":"RW","LM":"LW","ST1":"ST","ST2":"ST","RST":"ST","LST":"ST","RCM":"CM","LCM":"CM"}
expected={"3-4-2-1":{"GK":1,"CB":3,"RB":1,"LB":1,"DM":1,"CM":1,"CAM":1,"LW":1,"ST":1},"3-4-3":{"GK":1,"CB":3,"RB":1,"LB":1,"DM":1,"CM":1,"LW":1,"RW":1,"ST":1},"4-4-2":{"GK":1,"RB":1,"CB":2,"LB":1,"DM":1,"CM":1,"RW":1,"LW":1,"ST":2},"4-2-3-1":{"GK":1,"RB":1,"CB":2,"LB":1,"DM":1,"CM":1,"CAM":1,"RW":1,"LW":1,"ST":1},"4-3-1-2":{"GK":1,"RB":1,"CB":2,"LB":1,"DM":1,"CM":2,"CAM":1,"ST":2},"4-3-3":{"GK":1,"RB":1,"CB":2,"LB":1,"DM":1,"CM":2,"RW":1,"LW":1,"ST":1}}
def apply(s,q):
    k="uel-"+s; path="data/"+k+".json"; mp="data/managers/"+k+".json"
    raw,sha=read_source(q["sourceCommitSha"],k)
    check(sha==q["sourceBlobSha"] and raw["baseCommitSha"]==q["baseCommitSha"],"pinned source mismatch")
    check(not Path("audit/evaluation-applied/"+k+".json").exists(),"receipt exists")
    d=load(path); old=at(q["baseCommitSha"],path)
    check(d==old,"season document changed since evaluation base")
    check(d["meta"]["status"]!="approved","already finalized")
    cur=central["editions"][k]
    check(cur==at(q["baseCommitSha"],"data/manager-assessments.json")["editions"][k],"manager edition changed since base")
    local=load(mp); check(local==at(q["baseCommitSha"],mp),"local manager edition changed since base")
    oldids={p["id"]:p for p in d["players"]}
    final={p["id"]:p for p in q["players"]}
    adds={p["id"]:p for p in q["additions"]}
    check(len(final)==len(q["players"]) and len(adds)==len(q["additions"]),"duplicate source IDs")
    check(set(final)-set(oldids)==set(adds),"missing/extra addition")
    excludes=set(oldids)-set(final)
    check(excludes==set(q["exclusions"]),"unexpected exclusions "+str(excludes^set(q["exclusions"])))
    clubmap={c["id"]:c for c in d["clubs"]}
    src="https://github.com/wjdduddlf112/footballarch/blob/"+q["sourceCommitSha"]+"/audit/evaluation-inbox/"+k+".json"
    players=copy.deepcopy(d["players"])
    for p in q["additions"]:
        z=copy.deepcopy(p)
        z.setdefault("nameOriginal",z["name"])
        z.setdefault("nameKo",None)
        z.setdefault("clubNameOriginal",clubmap[z["club"]].get("nameOriginal",clubmap[z["club"]].get("name",z["club"])))
        z.setdefault("sources",[src])
        z.setdefault("eligibilityStatus","confirmed_candidate")
        for f in ("appearances","starts","minutes","goals","assists"): z.setdefault(f,None)
        check(fields(z)==fields(final[z["id"]]),"addition inconsistent "+z["id"])
        players.append(z)
    pd={p["id"]:p for p in players}
    roles={r["id"]:r for r in q["roles"]}
    for pid,p in pd.items():
        if pid in excludes:
            if eligible(p):
                p.update({"tier":None,"displayTier":None,"rank":None,"review":"excluded","candidateStatus":"excluded","eligibilityStatus":"not_eligible_final_candidate_slot","finalEvaluationSource":src,"exclusionReason":q["exclusions"][pid]})
                if "proposedTier" in p:p["proposedTier"]=None
            continue
        f=final[pid]
        check(p["club"] in d["evaluatedClubs"],"outside eligible club "+pid)
        check(not f.get("club") or f["club"]==p["club"],"club mismatch "+pid)
        # Name variations are checked against original identity and stable ID; not rewritten.
        if norm(f.get("name")) not in {norm(p.get("name")),norm(p.get("nameOriginal")),norm(p.get("nameKo"))}:
            check(pid in oldids and p.get("born")==oldids[pid].get("born"),"identity mismatch "+pid)
        if pid in roles:
            if pid in oldids: check(p.get("role")==oldids[pid].get("role"),"role conflict "+pid)
            else: check(p.get("role")==roles[pid]["new"],"addition role conflict "+pid)
            p["role"]=roles[pid]["new"]
        p.update(position=f["position"],tier=f["tier"],displayTier=f["tier"],rank=f["rank"],review="approved",assessmentStatus="final_evaluated",evaluationStatus="approved",rankStatus="independent_final_editorial_order",candidateStatus="approved",finalEvaluationSource=src)
        if "proposedTier" in p:p["proposedTier"]=f["tier"]
    for fact in q.get("facts",[]):
        p=pd[fact["id"]];check(p.get(fact["field"])==fact["old"],"fact change conflict");p[fact["field"]]=fact["new"]
    check({p["id"] for p in players if eligible(p)}==set(final),"active candidate set")
    for pos in set(x["position"] for x in final.values()):
        a=sorted([p for p in final.values() if p["position"]==pos],key=lambda p:p["rank"])
        check([p["rank"] for p in a]==list(range(1,len(a)+1)),"rank continuity "+pos)
        check(all(p["tier"] in tiers for p in a) and [tiers.index(p["tier"]) for p in a]==sorted(tiers.index(p["tier"]) for p in a),"tier/rank inversion "+pos)
    xi=[]
    for row in q["xi"]:
        pid=row["id"]; p=pd[pid]; slot=row["slot"]; pos=row.get("position",slots.get(slot,slot))
        if slot=="CM1":pos="DM"
        if slot=="CM2":pos="CM"
        if slot in ("ST-L","ST-R"):pos="ST"
        check(not row.get("primary") or row["primary"]==p["position"],"source XI primary mismatch "+pid)
        xi.append(dict(playerId=pid,position=pos,displayPosition=pos,tacticalSlot=slot,actualPosition=pos,seasonPrimaryPosition=p["position"],status="approved",alternates=[],reason="Independent final source: "+src,sources=[src]))
    check(len(xi)==11 and len(set(x["playerId"] for x in xi))==11,"invalid XI")
    check(dict(collections.Counter(x["position"] for x in xi))==expected[q["formation"]],"formation slots "+str(collections.Counter(x["position"] for x in xi)))
    check(all(x["playerId"] in final for x in xi),"ineligible XI")
    top={pid for pid,f in final.items() if f["tier"] in top_tiers}
    check(top==set(q["topClass"]),"top class set")
    # Explicit source manager rows only. Prior factual match attribution is unchanged.
    olds={key(m):m for m in cur["rankings"]}
    mrows=[]; mgrs=sorted(q["managers"],key=lambda m:m["rank"])
    check([m["rank"] for m in mgrs]==list(range(1,len(mgrs)+1)),"manager rank continuity")
    check(all(m["tier"] in tiers for m in mgrs),"manager tier")
    check(len(set(key(m) for m in mgrs))==len(mgrs),"duplicate manager")
    removed_mgrs=set(olds)-set(key(m) for m in mgrs)
    check(set(key(m) for m in mgrs)<=set(olds),"unknown manager appointment")
    excluded_mgrs=list(cur.get("excluded",[]))
    if s=="2010-11":
        check(removed_mgrs=={("m-uel-historical-olehluzhnyi","dynamo-kyiv")},"unexpected manager exclusion")
        mid,team=next(iter(removed_mgrs))
        attributed=[m for m in local["matches"] if any(m[side].get("team")==team and mid in m[side].get("managers",[]) for side in ("home","away"))]
        check(len(attributed)==4,"caretaker attribution count")
        excluded_mgrs.append({"id":mid,"team":team,"matches":4,"category":"temporary_assignment","reason":"Source decision: confirmed caretaker 2010-10-01 to 2010-12, not permanent substantive appointment; preserve four match attributions, remove ranking only.","sources":["https://www.uefa.com/uefaeuropaleague/news/01ec-0e76be570d2f-0330e380d46a-1000--semin-returns-to-dynamo-kyiv-helm/","https://fcdynamo.com/en/news/oleh_luzhnyy_named_caretaker_coach",src]})
    elif s=="2024-25":
        check(removed_mgrs=={("m-club-230371f54198d878","rangers")},"unexpected manager exclusion")
        excluded_mgrs.append({"id":"m-club-230371f54198d878","team":"rangers","matches":4,"category":"temporary_assignment","reason":"Source decision: interim manager, preserve factual match attributions.","sources":[src,"https://spfl.co.uk/news/barry-ferguson-to-lead-rangers"]})
    else:check(not removed_mgrs,"manager eligibility changed; requires exact exclusion/appointment reconciliation")
    for m in mgrs:
        z=copy.deepcopy(olds[key(m)])
        check(m["id"] in master,"unknown manager "+m["id"])
        z.update(tier=m["tier"],rank=m["rank"],status="approved",reason=m["reason"],bestManager=m["rank"]==1,finalDecision=True,sourceDecision=src)
        z["sources"]=list(dict.fromkeys(m.get("sources",z.get("sources",[]))+[src]))
        mrows.append(z)
    for p in players:
        if p["id"] in final:check(fields(p)==fields(final[p["id"]]),"final value mismatch")
    d["players"]=players;d["bestXi"]=xi;d["competitionTopClass"]=q["topClass"]
    if "legacy" in q:
        before_proxy={p["id"] for p in old["players"] if p.get("tier") in ("S","A+")}
        check(set(d.get("worldClass",[]))==before_proxy,"legacy is not confirmed local S/A+ proxy")
        d["worldClass"]=q["legacy"]
    if s in ("2004-05","2007-08"):d["worldClass"]=[f["id"] for f in q["players"] if f["tier"] in ("S","A+")]
    if s=="2010-11":
        for row in d["clubFormations"]:
            if row["club"]=="spartak-moskva":row["starters"]=["uel-2010-11-spartak-moskva-marcosrojo" if x=="uel-2010-11-spartak-moskva-nicolaspareja" else x for x in row["starters"]]
    d["meta"].update(status="approved",formation=q["formation"],bestXiNote="Independent final representative formation and Best XI; not an exhaustive modal formation audit.",bestXiReview={"status":"approved","source":src},independentFinalEvaluation={"sourceBlobSha":sha,"sourceCommitSha":q["sourceCommitSha"],"baseCommitSha":q["baseCommitSha"]})
    d["meta"].setdefault("verification",{}).update(finalEvaluatedCandidates=len(final),rankedFinalCandidates=len(final),playerCandidateCount=len(final),bestXiCount=11,approvedPlayerTiers=len(final))
    d.setdefault("audit",{})["independentFinalEvaluation"]={"status":"approved","source":src,"sourceBlobSha":sha,"activeCandidates":len(final),"excludedCandidates":sorted(excludes),"factChanges":q.get("facts",[])}
    if s=="2017-18":
        # Restored source candidate is no longer excluded by the provisional candidate audit.
        a=d.get("audit",{}).get("excludedCandidates")
        if isinstance(a,list):
            restored=set(adds)
            d["audit"]["excludedCandidates"]=[x for x in a if (x if isinstance(x,str) else x.get("id",x.get("playerId"))) not in restored]
    for f in ("matches","clubs","participants","groups","leaguePhase","knockout","qualifiers","evaluatedClubs"):check(d.get(f)==old.get(f),"historical data mutation "+f)
    comps=["premierleague","laliga","seriea","bundesliga","ligue1","ucl","uel","uecl"]
    other={r["id"] for c in comps if c!="uel" for r in central["editions"].get(c+"-"+s,{}).get("rankings",[]) if r["tier"] in top_tiers}
    old_m=other|{r["id"] for r in cur["rankings"] if r["tier"] in top_tiers}
    new_m=other|{r["id"] for r in mrows if r["tier"] in top_tiers}
    mf={"schema":"football-archive-verified-source-v1","season":s,"sourceBlobSha":sha,"sourceCommitSha":q["sourceCommitSha"],"baseCommitSha":q["baseCommitSha"],"players":{pid:fields(f) for pid,f in final.items()},"added":sorted(adds),"excluded":sorted(excludes),"historicalPlayerCount":len(old["players"]),"historicalActiveCount":len([p for p in old["players"] if eligible(p)]),"formation":q["formation"],"xi":[[x["tacticalSlot"],x["playerId"]] for x in xi],"managers":[{"id":r["id"],"team":r["team"],"tier":r["tier"],"rank":r["rank"]} for r in mrows],"historicalManagerRankings":cur["rankings"],"factChanges":q.get("facts",[]),"managerSourceEligibility":{"status":"pending_independent_world_review","newlyQualified":sorted(new_m-old_m),"formerlyQualified":sorted(old_m-new_m)}}
    save("audit/evaluation-verified-source/"+k+".json",mf)
    save(path,d)
    central["editions"][k]=dict(cur,status="approved",rankings=mrows)
    if excluded_mgrs:central["editions"][k]["excluded"]=excluded_mgrs
    if q["localManager"]:
        local["evaluations"]=mrows;save(mp,local)
    report["applied"][k]={"sourceBlobSha":sha,"sourceCommitSha":q["sourceCommitSha"],"baseCommitSha":q["baseCommitSha"],"players":len(final),"managers":len(mrows),"bestXi":11,"topClass":len(top),"bestManager":mrows[0]["id"]}
    return d,old
changes={}
for s,q in sorted(root["seasons"].items()):
    k="uel-"+s
    if k in report["applied"]:
        rec=load("audit/evaluation-applied/"+k+".json");check(rec["sourceBlobSha"]==q["sourceBlobSha"],"previous applied receipt mismatch")
        continue
    try:
        changes[k]=apply(s,q)
        report["held"].pop(k,None)
    except Exception as e:
        report["held"][k]=str(e);print("HELD",k,str(e),flush=True)
check(changes,"No season passed source validation")
save("data/manager-assessments.json",central)
# Generate canonical aliases, not a new identity scheme.
run("node","scripts/build-player-directory.mjs")
aliases={}
for f in Path("data/players/aliases").glob("*.json"):aliases.update(load(f))
for k,(d,old) in changes.items():
    s=k[4:];q=root["seasons"][s]; top=set(q["topClass"]); prior={p["id"] for p in old["players"] if p.get("tier") in top_tiers}
    rows=[]
    for p in d["players"]:
        if p["id"] not in top:continue
        pid=aliases.get(k+":"+p["id"]);check(pid,"missing generated source identity "+p["id"])
        rows.append(dict(profileId=pid,sourceId=p["id"],clubId=p["club"],position=p["position"],tier=p["tier"],rank=p["rank"],qualified=True))
    check(len(rows)==len(top),"world eligibility count")
    world["seasons"][s].setdefault("sourceEligibilityByCompetition",{})["uel"]={"sourceFile":"data/"+k+".json","updated":"2026-12-10","status":"independent_final_source_eligibility","candidateCount":len(rows),"newlyQualifiedSourceIds":sorted(top-prior),"removedQualifiedSourceIds":sorted(prior-top),"candidates":rows}
    world["meta"].setdefault("pendingCompetitionCandidateSync",{})[k]={"source":"data/"+k+".json","baselineCommit":q["baseCommitSha"],"season":s,"eligibleSourcePlayers":len(rows),"newlyEligibleSourcePlayers":len(top-prior),"removedEligibleSourcePlayers":len(prior-top),"linked":[dict(sourceId=r["sourceId"],worldId=r["profileId"],club=r["clubId"],position=r["position"],competitionTier=r["tier"],competitionRank=r["rank"],qualified=True,status="linked_existing_or_generated_profile_world_rating_unchanged") for r in rows],"removed":sorted(prior-top)}
# Assert no integrated rating or award fields were modified.
for s in original_world["seasons"]:
    for f in ("candidates","worldClass","bestXi","reviewCoverage"):check(world["seasons"][s].get(f)==original_world["seasons"][s].get(f),"integrated World changed")
check(central.get("world")==original_central.get("world"),"World manager changes")
for k in original_central["editions"]:
    if k not in changes:check(central["editions"][k]==original_central["editions"][k],"outside manager edition changed")
save("data/world-index.json",world)
run("node","scripts/build-player-directory.mjs")
run("node","scripts/build-manager-directory.mjs")
run("node","scripts/audit-world-candidate-evidence.mjs")
save("/tmp/uel-batch-application-report-1652.json",report)
print("PRETEST REPORT",json.dumps({"existing":len(report["existing"]),"applied":report["applied"],"held":report["held"]},ensure_ascii=False),flush=True)
run("node","--test","scripts/test-archive-2.mjs","scripts/test-hall-of-fame.mjs","scripts/test-manager-archive.mjs")
for f in ["audit-global-player-structure","verify-held-same-date-groups","verify-world-integration","verify-uefa-best-xi-completeness","verify-uel-2008-09-2016-17-audit","verify-uel-2017-18-2025-26-audit"]:run("node","scripts/"+f+".mjs")
changed=git("diff","--name-only").splitlines()
for k in changes:
    s=k[4:];q=root["seasons"][s]
    relevant=[p for p in changed if p in ("data/"+k+".json","data/managers/"+k+".json","data/manager-assessments.json","data/world-index.json","data/managers/index.json") or p.startswith("data/players/") or p.startswith("audit/world-candidate-evidence") or p in ("scripts/test-manager-archive.mjs","scripts/uel-historical-patch-core.mjs","scripts/verify-uel-2008-09-2016-17-audit.mjs")] + ["audit/evaluation-verified-source/"+k+".json"]
    rec={"schema":"football-archive-applied-v1","competition":"uel","season":s,"sourceBranch":q["sourceBranch"],"sourcePath":"audit/evaluation-inbox/"+k+".json","sourceBlobSha":q["sourceBlobSha"],"sourceCommitSha":q["sourceCommitSha"],"baseCommitSha":q["baseCommitSha"],"status":"APPLIED","changedPaths":relevant,"verificationSummary":dict(report["applied"][k],exactSourceValues=True,rankContinuity=True,eligibleWorldSource=True,existingTests="passed")}
    save("audit/evaluation-applied/"+k+".json",rec)
print("PASS: actual source changes, existing tests and receipts",json.dumps(report["applied"],ensure_ascii=False),flush=True)
