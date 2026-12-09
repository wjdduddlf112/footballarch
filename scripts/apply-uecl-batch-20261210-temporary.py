import collections, copy, gzip, json, pathlib, re, subprocess, unicodedata, traceback
P=pathlib.Path
def git(*a): return subprocess.check_output(["git",*a],text=True).strip()
def read(p): return json.loads(P(p).read_text())
def at(c,p): return json.loads(git("show",c+":"+p))
def write(p,j):
    p=P(p); p.parent.mkdir(parents=True,exist_ok=True)
    compact=p.exists() and "\n" not in p.read_text().strip()
    p.write_text(json.dumps(j,ensure_ascii=False,**({"separators":(",",":")} if compact else {"indent":2}))+"\n")
def norm(s): return "".join(c for c in unicodedata.normalize("NFKD",s or "").casefold() if c.isalnum())
def split(l): return [x.strip() for x in l.split("|")]
def sec(p,a,b): return p.split(a,1)[1].split(b,1)[0]
specs=[
("2021-22","39ca68d69e2a78e49e73fff408a89ef8d8ce5750","283655ea24462a53e7e3b8491dbb7778ef2fe1ab",146,5,4,8,60),
("2022-23","b04f3cb050868fa1bc752605fb8d2fcb27e6fd0f","54c9b364fd9329520689bdabb51e7b83628e830b",134,9,1,11,66),
("2023-24","0caf4b675734ff2bd625016f0e6579b58616b74c","4ab15eaf356b85af4513a2e5a647ee0015e97cb4",143,5,2,8,81),
("2024-25","b37233237b6255078dcea7c32743177af3e61a9e","915b304fbf4f77f39d03c25a57e38c7457c71511",142,7,3,10,70),
("2025-26","d1354213f2d1dae4cc78568f8833bf43b1b6603b","2441980385651bbd3f7291670563466e90990b29",140,11,0,12,86)]
positions="GK|CB|LB|RB|DM|CM|CAM|RW|LW|ST"
tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"]
ap="data/manager-assessments.json"; wp="data/world-index.json"
ratings=json.loads(gzip.decompress(P("data/world-candidate-ratings.json.gz").read_bytes()))
identity=collections.defaultdict(list)
for f in sorted(P("data").glob("*.json")):
    if not re.fullmatch(r"(?:laliga|premierleague|seriea|bundesliga|ligue1|ucl|uel|uecl)-\d{4}-\d{2}|worldcup-\d{4}",f.stem): continue
    for x in read(f).get("players",[]):
        if x.get("born"): identity[(norm(x.get("nameOriginal") or x.get("name")),x["born"])].append(x)
def arrays(p):
    return [json.JSONDecoder().raw_decode(p[m.start():])[0] for m in re.finditer(r"(?m)^\[\s*\n\s*\{",p)]
def read_rows(p):
    rows=[]
    for l in p.splitlines():
        a=split(l)
        if len(a)>=4 and a[0] in positions.split("|") and a[1].isdigit() and a[2] in tiers:
            rows.append((a[3],a[0],a[2],int(a[1]),a[4:]))
        elif len(a)==4 and a[1] in positions.split("|") and a[2] in tiers and a[3].isdigit():
            rows.append((a[0],a[1],a[2],int(a[3]),[]))
    return rows
def manager_rows(p,s):
    if s=="2021-22":
        a=arrays(p)[2]
        return [{k:v for k,v in x.items() if k!="old"} for x in a]
    result=[]
    for l in p.splitlines():
        a=split(l)
        if s in ["2022-23","2025-26"] and len(a)>5 and a[0].isdigit() and a[1] in tiers and a[2].startswith("m-"):
            result.append(dict(rank=int(a[0]),tier=a[1],id=a[2],team=a[4],reason="|".join(a[6:] if s=="2022-23" else a[5:])))
        elif s=="2023-24" and len(a)>=6 and a[0].startswith("m-") and a[3] in tiers and a[4].isdigit():
            result.append(dict(id=a[0],team=a[2],tier=a[3],rank=int(a[4]),reason="|".join(a[5:])))
        elif s=="2024-25" and len(a)>=5 and a[0].startswith("m-") and " -> " in a[3]:
            t,r=a[3].split(" -> ")[1].split("/")
            result.append(dict(id=a[0],team=a[2],tier=t,rank=int(r),reason="|".join(a[4:])))
    return result
def xi_rows(p,s,by):
    if s=="2021-22":
        x=arrays(p)[0]
        return [(r["slot"],r["playerId"]) for r in x]
    result=[]
    for l in p.splitlines():
        a=split(l)
        if len(a) in [2,3] and a[0] in ["GK","RB","RCB","LCB","CB","LB","DM","CM","RCM","LCM","CAM","LW","RW","ST"] and a[1] in by and (len(a)==2 or a[2] in tiers):
            result.append((a[0],a[1]))
    return result
def additions(p,s,missing):
    if s=="2021-22": return arrays(p)[1]
    if s in ["2023-24","2024-25"]:
        return [x for l in p.splitlines() if l.startswith('{"id"') for x in [json.loads(l)] if x["id"] in missing]
    out=[]
    for l in p.splitlines():
        a=split(l)
        if len(a)<8 or a[0] not in missing: continue
        if s=="2022-23" and len(a)>=12 and re.fullmatch(r"\d{4}-\d{2}-\d{2}",a[3]):
            id,name,ko,born,club,pos,apps,starts,minutes,goals,url,reason=a[:12]
            roles={"antonin-barak":"backup","thilo-kehrer":"backup","luca-ranieri":"backup","riccardo-saponara":"backup","taulant-xhaka":"starter","sergio-lopez":"backup","alessio-castro-montes":"starter","myron-van-brederode":"backup","radoslaw-murawski":"starter"}
            row=dict(id=id,name=name,nameOriginal=name,nameKo=ko,born=born,club=club,position=pos,role=roles[id],source=url,reason=reason)
            for k,v in zip(["appearances","starts","minutes","goals"],[apps,starts,minutes,goals]):
                if v.isdigit(): row[k]=int(v)
            out.append(row)
        elif s=="2025-26" and re.fullmatch(r"\d{4}-\d{2}-\d{2}",a[2]):
            id,name,born,club,pos,role,reason=a[:7]
            row=dict(id=id,name=name,nameOriginal=name,born=born,club=club,position=pos,role=role,reason=reason,sources=a[7:])
            matches=identity[(norm(name),born)]
            names={x["nameKo"] for x in matches if x.get("nameKo")}
            if len(names)==1: row["nameKo"]=next(iter(names))
            else: row["nameKo"]=name
            for k,pattern in [("appearances",r"(\d+)경기"),("starts",r"(\d+)선발"),("minutes",r"(?<!약 )\b(\d+)분"),("goals",r"(\d+)골"),("assists",r"(\d+)도움")]:
                match=re.search(pattern,reason)
                if match and not (id=="bundesliga-2024-mainz-robinzentner" and k=="starts"): row[k]=int(match[1])
            out.append(row)
    return out
receipts=[]; failures=[]
for s,commit,blob,total,nadd,nexclude,nmgr,ntop in specs:
    key="uecl-"+s; dp="data/"+key+".json"; mp="data/managers/"+key+".json"; sp="audit/evaluation-inbox/"+key+".json"; rp="audit/evaluation-applied/"+key+".json"
    try:
        assert not P(rp).exists(),"receipt appeared; no overwrite"
        assert git("rev-parse",commit+":"+sp)==blob
        src=at(commit,sp); base=src["baseCommitSha"]; p=src["patch"]
        assert (src["schema"],src["competition"],src["season"],src["status"])==("football-archive-evaluation-v1","uecl",s,"COMPLETE") and p.startswith("STATUS: COMPLETE\n")
        d=read(dp); m=read(mp); a=read(ap); w=read(wp)
        assert d==at(base,dp) and m==at(base,mp),"target file independent change"
        assert a["editions"][key]==at(base,ap)["editions"][key],"manager edition independent change"
        assert key not in w["meta"].get("pendingCompetitionCandidateSync",{}),"existing pending candidate sync"
        orig={x["id"]:x for x in d["players"]}; rows=read_rows(p); by={x[0]:x for x in rows}
        assert len(rows)==len(by)==total
        for pos in positions.split("|"):
            rank=sorted(x[3] for x in rows if x[1]==pos); assert rank==list(range(1,len(rank)+1)),pos
        missing=set(by)-set(orig); excluded=set(orig)-set(by)
        assert len(missing)==nadd and len(excluded)==nexclude,(missing,excluded)
        adds=additions(p,s,missing); assert len(adds)==nadd and {x["id"] for x in adds}==missing
        oldtop=set(d["competitionTopClass"]); top=[x[0] for x in rows if x[2] in tiers[:4]]
        assert len(top)==ntop
        if s=="2021-22": topline=re.search(r"Competition Top Class \(60\): ([^\n]+)",p)[1]
        elif s=="2022-23": topline=sec(p,"S/A+/A/A- 전체 66명:\n","\n")
        elif s=="2023-24": topline=re.search(r"최종 Top Class ID: ([^\n]+)",p)[1]
        elif s=="2024-25": topline=sec(p,"Competition Top Class 70명:\n","\n")
        else: topline=sec(p,"[Competition Top Class 최종 ID 86명]\n","\n")
        assert set(top)==set(topline.split(", ")),"top class explicit set mismatch"
        xi=xi_rows(p,s,by); assert len(xi)==11 and len({i for _,i in xi})==11,xi
        mgr=manager_rows(p,s); assert len(mgr)==nmgr and [x["rank"] for x in mgr]==list(range(1,nmgr+1)),mgr
        assert len({(x["id"],x["team"]) for x in mgr})==nmgr
        best=re.search(r"Best Manager:\s*(m-[\w-]+)",p)[1]; assert mgr[0]["id"]==best
        olda=copy.deepcopy(a); oldw=copy.deepcopy(w); oldd=copy.deepcopy(d); oldm=copy.deepcopy(m)
        # Exact eligible final pool. Excluded historical rows remain searchable in raw audit but are not candidates.
        for x in d["players"]:
            if x["id"] in excluded:
                x["eligibilityStatus"]="not_eligible_independent_final_candidate_selection"
                x["rank"]=None; x["tier"]=None
            else:
                _,pos,tier,rank,extra=by[x["id"]]
                x.update(position=pos,tier=tier,rank=rank,review="draft_unapproved")
                if s=="2021-22":
                    assert x["club"]==extra[0]
                    x["role"]=extra[2]
                x.pop("rankRange",None)
                x["rankStatus"]="independent_final_editorial_order"
                x["assessmentStatus"]="independent_final_qualitative_evaluation"
        for x in adds:
            _,pos,tier,rank,extra=by[x["id"]]
            assert x.get("position",pos)==pos and x.get("tier",tier)==tier and x.get("rank",rank)==rank
            x.update(position=pos,tier=tier,rank=rank,review="draft_unapproved",eligibilityStatus="main_draw_appearance_confirmed",rankStatus="independent_final_editorial_order",assessmentStatus="independent_final_qualitative_evaluation")
            x.setdefault("nameOriginal",x["name"]); x.setdefault("nameKo",x["name"])
            if s=="2021-22": assert x["club"]==extra[0] and x["role"]==extra[2]
            assert x["club"] in d["evaluatedClubs"] and re.fullmatch(r"\d{4}-\d{2}-\d{2}",x["born"])
            x.setdefault("clubNameOriginal",next((c.get("nameOriginal",c.get("name")) for c in d["clubs"] if c["id"]==x["club"]),x["club"]))
            x.setdefault("evidence",[{"type":"independent_final_evaluation","note":x.get("reason","Explicitly supplied candidate record"),"source":x.get("source",x.get("sources"))}])
            d["players"].append(x)
        now={x["id"]:x for x in d["players"]}
        roles={"2022-23":{"pedro-rebocho":"starter","barry-douglas":"backup","nurio-fortuna":"backup","jesper-karlsson":"starter"},"2024-25":{"moritz-oswald":"backup","santeri-haarala":"backup"},"2025-26":{"jeroen-zoet":"backup","barnabas-varga":"backup","zini":"backup"}}.get(s,{})
        for id,role in roles.items(): now[id]["role"]=role
        active=[x for x in d["players"] if x["id"] in by]
        assert len(active)==total and len(now)==len(d["players"])
        assert all((x["position"],x["tier"],x["rank"])==by[x["id"]][1:4] for x in active)
        assert all(sum(x["club"]==club for x in active)<=22 for club in d["evaluatedClubs"])
        assert set(x["club"] for x in active)==set(d["evaluatedClubs"])
        d["competitionTopClass"]=top
        elite=[x[0] for x in rows if x[2] in tiers[:2]]
        if s in ["2023-24","2025-26"]:
            if s=="2023-24": explicit=re.search(r"최종 대회 worldClass 후보 ID: ([^\n]+)",p)[1].split(". 통합")[0].split(", ")
            else: explicit=re.search(r"최종 S/A\+ IDs: ([^\n]+)",p)[1].rstrip(".").split(", ")
            assert set(explicit)==set(elite)
            d["worldClass"]=elite
        elif s in ["2022-23","2024-25"]:
            assert set(oldd["worldClass"])=={x["id"] for x in oldd["players"] if x.get("tier") in tiers[:2]},"legacy worldClass meaning ambiguous"
            d["worldClass"]=elite
        # 2021 source specifically preserves legacy worldClass.
        formation="4-3-3" if s=="2022-23" else "4-2-3-1"
        slotnorm={"RCB":"CB","LCB":"CB","RCM":"CM","LCM":"CM"}
        d["bestXi"]=[{"position":slotnorm.get(slot,slot),"playerId":id,"primaryPosition":by[id][1],"displayPosition":slot} for slot,id in xi]
        d["meta"]["formation"]=formation
        d["meta"].setdefault("bestXiReview",{}).update(formation=formation,note="Independent final evaluation; tactical slot and primary role are separate. Separate publication approval remains unchanged.")
        v=d["meta"]["verification"]; v.update(candidateCount=total,candidateCompleteness="independent_final_candidate_review_complete",independentFinalEvaluatedPlayers=total,independentFinalUnreviewedPlayers=0,rankedProvisionalCandidates=total,provisionalTiers=total)
        d["meta"]["evaluationMethod"]="Independent final qualitative 60/30/10 evaluation; no fabricated numeric scores; historical individual source limitations retained."
        d["meta"]["rankMethod"]="Exact independent final editorial position ranking."
        finalaudit=dict(status="COMPLETE",sourceCommitSha=commit,sourceBlobSha=blob,baseCommitSha=base,finalEvaluatedPlayers=total,addedPlayerIds=sorted(missing),excludedPlayerIds=sorted(excluded),excludedOriginalPlayers=[orig[id] for id in sorted(excluded)],finalManagerCount=nmgr,topClass=ntop,formation=formation,source="audit/"+key+"-final-evaluation-20261210.txt")
        # Preserve original excluded source records, not mutated aliases.
        finalaudit["excludedOriginalPlayers"]=[x for x in oldd["players"] if x["id"] in excluded]
        d["audit"]["independentFinalEvaluation"]=finalaudit
        olded=a["editions"][key]; oldmgr={(x["id"],x["team"]):x for x in olded["rankings"]}
        master=read("data/manager-master.json")
        evaluations=[]
        for x in mgr:
            id,team=x["id"],x["team"]; assert id in master and team in m["eligibleTeams"]
            assert any(id in side.get("managers",[]) and side["team"]==team for game in m["matches"] for side in [game["home"],game["away"]])
            prev=oldmgr.get((id,team),{})
            row=copy.deepcopy(prev); row.update(id=id,team=team,rank=x["rank"],tier=x["tier"],reason=x["reason"],status=olded["status"])
            row["tactic"]=x.get("tactic") or row.get("tactic") or "세부 전술 배치 미확인; 평가 원문 근거 참조."
            row["sources"]=list(dict.fromkeys((row.get("sources") or [])+["https://github.com/wjdduddlf112/footballarch/blob/"+commit+"/"+sp]))
            row.pop("bestManager",None)
            if x["rank"]==1: row["bestManager"]=True
            evaluations.append(row)
        oldex=copy.deepcopy(olded.get("excluded",[])); evaluated={(x["id"],x["team"]) for x in evaluations}
        oldex=[x for x in oldex if (x["id"],x["team"]) not in evaluated]
        for (id,team),x in oldmgr.items():
            if (id,team) in evaluated: continue
            count=sum(id in side.get("managers",[]) and side["team"]==team for game in m["matches"] for side in [game["home"],game["away"]])
            oldex.append(dict(id=id,team=team,matches=count,category="temporary_assignment",reason="독립 최종 평가 원문에 따라 임시 대행 제외; 경기 귀속 보존.",sources=x["sources"]))
        m["evaluations"]=evaluations
        olded.update(rankings=copy.deepcopy(evaluations),excluded=oldex,context="독립 최종 평가 원문의 확정 상대평가. 실제 대회 100%, 기존 별도 승인 상태 유지.")
        # World Manager independent aggregate remains unchanged; hold season if it loses all qualifying supporting competition records.
        for result in a.get("world",{}).get(s,{}).get("rankings",[]):
            assert any(any(x["id"]==result["id"] and x["tier"] in tiers[:4] for x in a["editions"].get(c+"-"+s,{}).get("rankings",[])) for c in result["competitions"]),"World Manager supporting source conflict: "+result["id"]
        world=a.get("world",{}).get(s)
        if world:
            candidates={x["id"] for c in ["premierleague","laliga","seriea","bundesliga","ligue1","ucl","uel","uecl"] for x in a["editions"].get(c+"-"+s,{}).get("rankings",[]) if x["tier"] in tiers[:4]}
            covered={x["id"] for k in ["rankings","notSelected","held"] for x in world.get(k,[])}
            assert candidates==covered, "World Manager candidate coverage conflict: removed="+str(sorted(covered-candidates))+" added="+str(sorted(candidates-covered))
        # Existing independent WORLD rating data is immutable. Source eligibility is synchronized in the established pending metadata format.
        ratingids={x[0] for x in ratings["seasons"][s]}
        wi=collections.defaultdict(set)
        for id in ratingids:
            person=ratings["players"][id]; born=ratings.get("identityEvidence",{}).get(id,{}).get("born") or person[2]
            if born: wi[(norm(person[1]),born)].add(id)
        def source_row(id,qualified):
            x=now[id]
            return dict(sourceId=id,nameOriginal=x.get("nameOriginal") or x["name"],born=x.get("born"),club=x["club"],position=x["position"],competitionTier=x["tier"],competitionRank=x["rank"],qualified=qualified)
        linked=[]; pending=[]
        for id in top:
            row=source_row(id,True); row["newlyEligible"]=id not in oldtop
            ids=wi[(norm(row["nameOriginal"]),row["born"])]
            if len(ids)==1:
                row.update(worldId=next(iter(ids)),status="linked_existing_world_rating_unchanged"); linked.append(row)
            else: row["status"]="pending_world_identity_or_rating_review"; pending.append(row)
        removed=[source_row(id,False) for id in sorted(oldtop-set(top))]
        w["meta"].setdefault("pendingCompetitionCandidateSync",{})[key]=dict(source=dp,baselineCommit=base,season=s,eligibleSourcePlayers=ntop,newlyEligibleSourcePlayers=len(set(top)-oldtop),removedEligibleSourcePlayers=len(removed),existingCandidateIdentityMatches=len(linked),linked=linked,pending=pending,removed=removed,note="Only competition source qualification metadata changed; independent WORLD ratings, selections and Hall of Fame preserved.")
        check=copy.deepcopy(w); del check["meta"]["pendingCompetitionCandidateSync"][key]; assert check==oldw
        assert all(d[k]==oldd[k] for k in d if k not in ["players","bestXi","competitionTopClass","worldClass","meta","audit"])
        assert all(m[k]==oldm[k] for k in m if k!="evaluations")
        assert all(a[k]==olda[k] for k in a if k!="editions")
        assert all(a["editions"][k]==olda["editions"][k] for k in a["editions"] if k!=key)
        write(dp,d);write(mp,m);write(ap,a);write(wp,w)
        auditpath="audit/"+key+"-final-evaluation-20261210.txt";P(auditpath).write_text(p)
        receipts.append(dict(schema="football-archive-applied-v1",competition="uecl",season=s,sourceBranch="archive-eval/"+key,sourcePath=sp,sourceBlobSha=blob,sourceCommitSha=commit,baseCommitSha=base,status="APPLIED",verificationSummary=dict(players=total,added=nadd,excluded=nexclude,managers=nmgr,bestXi=11,bestManager=best,topClass=ntop,sourceValues="exact",worldIndependentRatings="unchanged",candidateGained=len(set(top)-oldtop),candidateRemoved=len(removed))))
        print("STAGED",key,total,nmgr,ntop,flush=True)
    except Exception as e:
        traceback.print_exc()
        failures.append({"key":key,"error":str(e)})
        print("HELD",key,repr(e),flush=True)
P("/tmp/uecl-apply-receipts.json").write_text(json.dumps(receipts))
P("/tmp/uecl-apply-failures.json").write_text(json.dumps(failures))
assert receipts,"No validated seasons"
# Historical factual tests keep their prior assertions for unmodified editions.
# For final editions, assert the exact new pool/exclusion counts, known stat ranges, and the authorized formation.
test=P("scripts/verify-uecl-2021-22-2025-26-audit.mjs"); t=test.read_text()
def change(a,b):
    global t
    assert t.count(a)==1,a
    t=t.replace(a,b)
change('assert.equal(ps.length,players[i]);','const finalEval=d.audit.independentFinalEvaluation;assert.equal(ps.length,finalEval?finalEval.finalEvaluatedPlayers+finalEval.excludedPlayerIds.length:players[i]);')
change('p.starts<=p.appearances&&','(p.starts==null||p.appearances==null||p.starts<=p.appearances)&&')
change('assert.equal(ps.length-active.length,excluded[i]);assert(ps.filter(p=>!active.includes(p)).every(p=>p.appearances===0));','assert.equal(ps.length-active.length,finalEval?finalEval.excludedPlayerIds.length:excluded[i]);if(finalEval){assert.deepEqual(ps.filter(p=>!active.includes(p)).map(p=>p.id).sort(),[...finalEval.excludedPlayerIds].sort());assert.equal(active.length,finalEval.finalEvaluatedPlayers);const ranks=Map.groupBy(active,p=>p.position);for(const group of ranks.values())assert.deepEqual(group.map(p=>p.rank).sort((a,b)=>a-b),group.map((_,i)=>i+1));assert.deepEqual([...d.competitionTopClass].sort(),active.filter(p=>["S","A+","A","A-"].includes(p.tier)).map(p=>p.id).sort());}else assert(ps.filter(p=>!active.includes(p)).every(p=>p.appearances===0));')
change('["GK","RB","CB","CB","LB","DM","CM","CAM","LW","RW","ST"].sort()','(finalEval?.formation==="4-3-3"?["GK","RB","CB","CB","LB","DM","CM","CM","LW","RW","ST"]:["GK","RB","CB","CB","LB","DM","CM","CAM","LW","RW","ST"]).sort()')
change('assert.equal(ui.players.filter(p=>playerStats(p,d,"uecl").assists!==undefined).length,assists[i]+addedAssists.length);','if(finalEval){const archived=[...ui.players,...ps.filter(p=>!active.includes(p))];assert.equal(archived.filter(p=>!finalEval.addedPlayerIds.includes(p.id)&&playerStats(p,d,"uecl").assists!==undefined).length,assists[i]+archived.filter(p=>d.audit.playerStatisticsBackfill?.resolvedHeld?.[p.id]?.assists!=null).length);}else assert.equal(ui.players.filter(p=>playerStats(p,d,"uecl").assists!==undefined).length,assists[i]+addedAssists.length);')
test.write_text(t)
print("SEASON STAGING COMPLETE",len(receipts),"HELD",failures,flush=True)
