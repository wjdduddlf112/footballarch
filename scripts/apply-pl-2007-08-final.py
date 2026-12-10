import json, copy, subprocess, hashlib, pathlib, collections
from pathlib import Path
def git(*a): return subprocess.check_output(["git",*a],text=True).strip()
def run(*a): subprocess.run(a,check=True)
def load(p): return json.loads(Path(p).read_text())
def save(p,d): Path(p).parent.mkdir(parents=True,exist_ok=True);Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+"\n")
def check(x,m):
    if not x: raise ValueError(m)
base="fa706e06b491537c139d751dd0e57b8e4527af56"
ref="3b3f3bb497b27d4e5dea6dbc6fcc36ca325e4cdd"
sha="af736a0a23ab9a1c3a0d2525def0f497cf0ac3a8"
k="premierleague-2007-08"; s="2007-08"; sp="audit/evaluation-inbox/"+k+".json"; ap="audit/"+k+"-final-evaluation-20261210.txt"
src="https://github.com/wjdduddlf112/footballarch/blob/"+ref+"/"+sp
check(git("rev-parse","origin/main")==base,"main moved")
check(git("rev-parse",ref+":"+sp)==sha,"source blob")
q=json.loads(git("show",ref+":"+sp));check(q["schema"]=="football-archive-evaluation-v1" and q["status"]=="COMPLETE" and q["competition"]=="premierleague" and q["season"]==s and q["baseCommitSha"]==base,"source metadata")
raw=q["patch"];check(raw.startswith("STATUS: COMPLETE\n"),"source completion")
p=json.loads(raw.split("\n",3)[3])
Path(ap).write_text(raw)
d=load("data/"+k+".json");old=copy.deepcopy(d)
central=load("data/manager-assessments.json");oldcentral=copy.deepcopy(central)
local=load("data/managers/"+k+".json");oldlocal=copy.deepcopy(local)
world=load("data/world-index.json");oldworld=copy.deepcopy(world)
tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"]
final={r["id"]:r for r in p["players"]}; oldids={r["id"]:r for r in d["players"]}; adds={r["id"]:r for r in p["additions"]}
check(len(final)==176 and len(oldids)==172 and len(adds)==4 and set(final)==set(oldids)|set(adds) and not set(oldids)&set(adds),"candidate coverage")
fields=["club","born","nameOriginal","nameKo","role","leagueAppearances","leagueStarts","leagueGoals","leagueAssists","leagueMinutes"]
def facts(z):return {f:z.get(f) for f in fields}
for x in p["additions"]:d["players"].append(copy.deepcopy(x))
for z in d["players"]:
    f=final[z["id"]];check(z["club"]==f["club"] and z["name"]==f["name"],"identity "+z["id"])
    z.update(position=f["position"],tier=f["tier"],rank=f["rank"],evaluationStatus="independent_final_qualitative_evaluation",rankStatus="independent_final_editorial_order",finalEvaluationSource=ap,review="draft_unapproved")
    if z["id"] in oldids:
        z["preFinalEditorialRationale"]={k:z[k] for k in ("assessmentRationale","rankRationale") if k in z}
    z["assessmentRationale"]="2007-08 최종 정성 상대평가(60/30/10): "+f["position"]+" "+f["tier"]+", "+str(f["rank"])+"위. 당해 리그 "+str(z.get("leagueAppearances"))+"경기 "+str(z.get("leagueStarts"))+"선발; 과거 시즌 기여와 실제 전술 역할을 함께 고려. 개별 경기 평점 전수검증은 아님."
    z["rankRationale"]="확정 포지션 내 상대순위 "+str(f["rank"])+"위. "+src
    if z["id"] in adds:
        z["positionMajorityVerified"]=False
        z["candidateRationale"]="Verified season-specific league participation; editorial rotation candidate."
    if z["id"].removeprefix("pl-2007-08-") in p["positionDecisions"]:
        z["finalPositionDecision"]=p["positionDecisions"][z["id"].removeprefix("pl-2007-08-")]
        z["positionMajorityVerified"]=False
    if z["id"] in oldids:check(facts(z)==facts(oldids[z["id"]]),"fact change")
for pos in set(r["position"] for r in final.values()):
    a=sorted([r for r in final.values() if r["position"]==pos],key=lambda r:r["rank"])
    check([r["rank"] for r in a]==list(range(1,len(a)+1)) and [tiers.index(r["tier"]) for r in a]==sorted(tiers.index(r["tier"]) for r in a),"rank "+pos)
d["bestXi"]=[dict(playerId=x["id"],position=x["position"],displayPosition=x["position"],tacticalSlot=x["slot"],actualPosition=x["primary"],seasonPrimaryPosition=x["primary"],reason=x["reason"]+" | "+src) for x in p["xi"]]
check(len(d["bestXi"])==11 and len(set(x["playerId"] for x in d["bestXi"]))==11,"XI")
d["meta"]["candidateCount"]=len(final);d["meta"]["formation"]=p["formation"]
d["meta"]["independentFinalEvaluation"]={"status":"complete_independent_review","sourceBlobSha":sha,"evaluated":176,"added":4,"excluded":0,"source":src}
d["meta"]["playerAssessmentStatus"]="independent_final_qualitative_evaluation"
d["meta"]["bestXiReview"].update(formation=p["formation"],source=ap,note="Independent final editorial decision; separate approval status unchanged.")
a=d["meta"]["playerCandidateReview"]
a.update(status="independent_final_editorial",startsComplete=sum(z.get("leagueStarts") is not None for z in d["players"]),startsMissing=sum(z.get("leagueStarts") is None for z in d["players"]),goalsComplete=sum(z.get("leagueGoals") is not None for z in d["players"]),primarySeasonLeagueStatRows=len(final),leagueStartsEntered=sum(z.get("leagueStarts") is not None for z in d["players"]),leagueStartsMissing=sum(z.get("leagueStarts") is None for z in d["players"]),actualCandidateCountByClub=dict(collections.Counter(z["club"] for z in d["players"])),actualRolesByClub={c:dict(collections.Counter(z["role"] for z in d["players"] if z["club"]==c)) for c in set(z["club"] for z in d["players"])},sourceAuditSummary="176 candidates; independent qualitative final decisions; modal position minutes not independently verified.")
d["meta"]["finalEditorialResolution"]={"positions":p["positionDecisions"],"candidates":p["candidateDecisions"],"limits":p["limits"]}
check(all(d[f]==old[f] for f in ("clubs","qualifiers","standings")),"historical data change")
oldm=central["editions"][k]; lookup={(x["id"],x["team"]):x for x in oldm["rankings"]}
rows=[]
for r in p["managers"]:
    z=copy.deepcopy(lookup[(r["id"],r["team"])]);z.update(tier=r["tier"],rank=r["rank"],reason=r["reason"],bestManager=r["bestManager"],finalDecision=True,sourceDecision=src);z["sources"]=list(dict.fromkeys(z.get("sources",[])+[src]));rows.append(z)
check(len(rows)==9 and sum(z["bestManager"] for z in rows)==1,"managers")
central["editions"][k]=dict(oldm,rankings=rows,seasonWeights=[100,0,0],finalEvaluationSource=src,independentFinalEvaluation={"status":"complete_independent_review","sourceBlobSha":sha})
local["evaluations"]=rows
check(local["matches"]==oldlocal["matches"],"manager matches")
save("data/"+k+".json",d);save("data/managers/"+k+".json",local);save("data/manager-assessments.json",central)
run("node","scripts/build-player-directory.mjs")
aliases={}
for f in Path("data/players/aliases").glob("*.json"):aliases.update(load(f))
top=[z for z in d["players"] if z["tier"] in tiers[:4]]
prior={z["id"] for z in old["players"] if z["tier"] in tiers[:4]};new={z["id"] for z in top}
rows=[];linked=[]
for z in top:
    pid=aliases.get(k+":"+z["id"]);check(pid,"missing alias "+z["id"])
    rows.append(dict(profileId=pid,sourceId=z["id"],clubId=z["club"],position=z["position"],tier=z["tier"],rank=z["rank"],qualified=True))
    linked.append(dict(sourceId=z["id"],nameOriginal=z["nameOriginal"],born=z["born"],club=z["club"],position=z["position"],competitionTier=z["tier"],competitionRank=z["rank"],qualified=True,newlyEligible=z["id"] not in prior,worldId=pid,status="linked_existing_or_generated_profile_world_rating_unchanged"))
world["seasons"][s].setdefault("sourceEligibilityByCompetition",{})["premierleague"]={"sourceFile":"data/"+k+".json","updated":"2026-12-10","status":"independent_final_source_eligibility","candidateCount":len(rows),"newlyQualifiedSourceIds":sorted(new-prior),"removedQualifiedSourceIds":sorted(prior-new),"candidates":rows}
world["meta"].setdefault("pendingCompetitionCandidateSync",{})[k]={"source":"data/"+k+".json","baselineCommit":base,"season":s,"eligibleSourcePlayers":len(top),"newlyEligibleSourcePlayers":len(new-prior),"removedEligibleSourcePlayers":len(prior-new),"linked":linked,"pending":[],"removed":sorted(prior-new),"note":"Source qualification only; independent World grades and awards unchanged."}
for season in oldworld["seasons"]:
    for field in ["candidates","worldClass","bestXi","reviewCoverage"]:check(world["seasons"][season].get(field)==oldworld["seasons"][season].get(field),"World evaluation changed")
check(central.get("world")==oldcentral.get("world"),"World managers")
for edition in oldcentral["editions"]:
    if edition!=k:check(central["editions"][edition]==oldcentral["editions"][edition],"other manager edition changed")
save("data/world-index.json",world)
run("node","scripts/build-player-directory.mjs")
run("node","scripts/build-manager-directory.mjs")
run("node","scripts/audit-world-candidate-evidence.mjs")
manifest={"schema":"football-archive-final-source-verification-v1","season":s,"sourceBlobSha":sha,"sourceCommitSha":ref,"sourceAudit":ap,"auditSha256":hashlib.sha256(Path(ap).read_bytes()).hexdigest(),"formation":p["formation"],"players":{z["id"]:[z["position"],z["tier"],z["rank"]] for z in final.values()},"xi":[[x["slot"],x["id"]] for x in p["xi"]],"managers":[[x["id"],x["team"],x["tier"],x["rank"],x["bestManager"]] for x in p["managers"]],"added":sorted(adds),"removed":[],"oldFacts":{z["id"]:facts(z) for z in old["players"]},"newFacts":{z["id"]:facts(z) for z in p["additions"]},"qualifiers":old["qualifiers"],"standings":old["standings"]}
save("audit/evaluation-verified-source/"+k+".json",manifest)
run("node","scripts/verify-final-pl-source.mjs",s)
run("node","--test","scripts/test-archive-2.mjs","scripts/test-hall-of-fame.mjs","scripts/test-manager-archive.mjs")
for f in ["verify-premierleague","audit-global-player-structure","verify-held-same-date-groups","verify-world-integration"]:run("node","scripts/"+f+".mjs")
paths=git("diff","--name-only").splitlines()+[ap,"audit/evaluation-verified-source/"+k+".json","audit/evaluation-applied/"+k+".json"]
save("audit/evaluation-applied/"+k+".json",{"schema":"football-archive-applied-v1","competition":"premierleague","season":s,"sourceBranch":"archive-eval/"+k,"sourcePath":sp,"sourceBlobSha":sha,"sourceCommitSha":ref,"baseCommitSha":base,"applicationBaseCommitSha":base,"status":"APPLIED","changedPaths":sorted(set(paths)),"verificationSummary":{"players":176,"added":4,"excluded":0,"managers":9,"bestXi":11,"bestManager":p["managers"][0]["id"],"topClass":len(top),"candidateGained":len(new-prior),"candidateRemoved":len(prior-new),"sourceValues":"exact","worldIndependentRatings":"unchanged","derivedIndexes":"rebuilt","existingTests":"passed","deployment":"not asserted"}})
print("PASS FINAL PL 2007-08",len(final),len(top),flush=True)
