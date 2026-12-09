import collections, copy, gzip, json, pathlib, re, subprocess, unicodedata, traceback
P=pathlib.Path
def git(*a): return subprocess.check_output(["git",*a],text=True).strip()
def load(p): return json.loads(P(p).read_text())
def at(c,p): return json.loads(git("show",c+":"+p))
def write(p,j):
    p=P(p); p.parent.mkdir(parents=True,exist_ok=True)
    compact=p.exists() and "\n" not in p.read_text().strip()
    p.write_text(json.dumps(j,ensure_ascii=False,**({"separators":(",",":")} if compact else {"indent":2}))+"\n")
def norm(s): return "".join(c for c in unicodedata.normalize("NFKD",s or "").casefold() if c.isalnum())
def split(l): return [x.strip() for x in l.split("|")]
tiers=["S","A+","A","A-","B+","B","B-","C+","C","C-","D"]
positions="GK CB LB RB DM CM CAM LW RW ST".split()
specs=[("2002-03","4734119501fa8d8c382a705dc867281ecd4f3d98","8c2dc8a4d689dda56b7e15732cddadf5149e5357",134,2,8,54,17)]
ap="data/manager-assessments.json"; wp="data/world-index.json"
ratings=json.loads(gzip.decompress(P("data/world-candidate-ratings.json.gz").read_bytes()))
master=load("data/manager-master.json")
receipts=[]; failures=[]
for s,commit,blob,total,nadd,nmgr,ntop,nelite in specs:
    key="premierleague-"+s; dp="data/"+key+".json"; mp="data/managers/"+key+".json"; sp="audit/evaluation-inbox/"+key+".json"; rp="audit/evaluation-applied/"+key+".json"; auditpath="audit/"+key+"-final-evaluation-20261210.txt"; test="scripts/verify-pl-"+s+"-draft.mjs"
    paths=[dp,mp,ap,wp,test,auditpath]; backup={p:P(p).read_bytes() if P(p).exists() else None for p in paths}
    try:
        assert not P(rp).exists(),"receipt appeared; no overwrite"
        assert git("rev-parse",commit+":"+sp)==blob
        src=at(commit,sp); base=src["baseCommitSha"]; p=src["patch"]
        assert (src["schema"],src["competition"],src["season"],src["status"])==("football-archive-evaluation-v1","premierleague",s,"COMPLETE") and p.startswith("STATUS: COMPLETE\n")
        d=load(dp); m=load(mp); a=load(ap); w=load(wp)
        assert d==at(base,dp) and m==at(base,mp),"independent season file change"
        assert a["editions"][key]==at(base,ap)["editions"][key],"independent manager edition change"
        assert key not in w["meta"].get("pendingCompetitionCandidateSync",{}),"existing pending candidate sync"
        oldd=copy.deepcopy(d); oldm=copy.deepcopy(m); olda=copy.deepcopy(a); oldw=copy.deepcopy(w)
        lines=p.splitlines()
        header=next(i for i,l in enumerate(lines) if re.match(r"^(최종 선수 전체|전체 확정 선수|\[선수 전수 최종값|전원 최종 평가|=== 전체 최종 선수 목록)",l))
        rows=[]
        for l in lines[header+1:header+1+total]:
            v=split(l)
            if s=="2000-01": id,name,pos,tier,rank=v[:5]; club=None
            elif s=="2002-03": id,name,club,pos,tier,rank=v[:6]
            else: pos,rank,tier,id,name=v[:5]; club=v[5] if s=="1999-00" else None
            assert pos in positions and tier in tiers and rank.isdigit() and id.startswith("pl-"),l
            rows.append(dict(id=id,name=name,club=club,position=pos,tier=tier,rank=int(rank)))
        by={x["id"]:x for x in rows}; assert len(by)==total
        overrides={"pl-2002-03-fresh-arsenal-11":{"tier":"B","before":12,"after":13},"pl-2002-03-fresh-southampton-13":{"tier":"B+","before":13,"after":12}}
        for id,o in overrides.items():
            assert by[id]["position"]=="CM" and by[id]["tier"]==o["tier"] and by[id]["rank"]==o["before"]
            by[id]["rank"]=o["after"]
        for pos in positions:
            rr=sorted((x for x in rows if x["position"]==pos),key=lambda x:x["rank"])
            assert [x["rank"] for x in rr]==list(range(1,len(rr)+1))
            assert [tiers.index(x["tier"]) for x in rr]==sorted(tiers.index(x["tier"]) for x in rr)
        orig={x["id"]:x for x in d["players"]}; missing=set(by)-set(orig); extra=set(orig)-set(by)
        transfer={"pl-1999-00-final-audit-liverpool-emile-heskey"} if s=="1999-00" else set()
        assert len(missing)==nadd and extra==transfer,(missing,extra)
        adds=[]
        for z in re.finditer(r'(?m)^\{\s*(?:"id"|\n\s*"id")',p):
            try: row=json.JSONDecoder().raw_decode(p[z.start():])[0]
            except ValueError: continue
            if row.get("id") in missing: adds.append(row)
        assert len(adds)==nadd and {x["id"] for x in adds}==missing,missing
        url="https://github.com/wjdduddlf112/footballarch/blob/"+commit+"/"+sp
        for x in d["players"]+adds:
            if x["id"] in transfer:
                assert x.get("evaluationReference")=="pl-1999-00-independent-outfield-067" and x["rank"] is None and x["tier"]=="B+" and x["position"]=="ST"
                continue
            row=by[x["id"]]
            assert norm(x["name"])==norm(row["name"]) or norm(x.get("nameOriginal"))==norm(row["name"]),(x["id"],x["name"],row["name"])
            assert not row["club"] or row["club"]==x["club"]
            if x["id"] in missing:
                assert all(x.get(k,row[k])==row[k] for k in ("tier","rank","position"))
                x.setdefault("nameOriginal",x["name"]); x.setdefault("clubNameOriginal",next(c.get("nameOriginal",c.get("name")) for c in d["clubs"] if c["id"]==x["club"]))
                x.setdefault("season",s); x["review"]="draft_unapproved"
            before=tuple(x.get(k) for k in ("position","tier","rank"))
            after=tuple(row[k] for k in ("position","tier","rank"))
            if before!=after or x["id"] in missing:
                if x.get("assessmentRationale"): x["previousAssessmentRationale"]=x["assessmentRationale"]
                x["assessmentRationale"]=f"독립 최종 평가 원문 확정: {row['position']} {row['rank']}위, {row['tier']}. 60/30/10 정성 비교; 개별 역사 사료의 미확인 사항 유지. 상세 근거: {auditpath}"
                x["rankRationale"]=f"독립 최종 평가 적용값 {row['position']} {row['rank']}위 ({row['tier']})."
            x.update({k:row[k] for k in ("position","tier","rank")})
            x.pop("rankRange",None)
            x["evaluationStatus"]="independent_final_qualitative_evaluation"
            x["rankStatus"]="independent_final_editorial_order"
            x["finalEvaluationSource"]=auditpath
        d["players"].extend(adds); now={x["id"]:x for x in d["players"]}
        assert len(now)==len(d["players"])==total+len(transfer)
        assert all(tuple(now[id][k] for k in ("position","tier","rank"))==tuple(row[k] for k in ("position","tier","rank")) for id,row in by.items())
        eligible={x["club"] for x in d["qualifiers"]}; assert set(x["club"] for x in d["players"])==eligible
        assert all(sum(x["club"]==club for x in d["players"])<=22 for club in eligible)
        top=[x["id"] for x in rows if x["tier"] in tiers[:4]]; elite=[x["id"] for x in rows if x["tier"] in tiers[:2]]
        oldtop={x["id"] for x in oldd["players"] if x.get("tier") in tiers[:4] and x.get("rank") is not None}
        assert len(top)==ntop and len(elite)==nelite
        if "competitionTopClass" in d: d["competitionTopClass"]=top
        if "worldClass" in d: d["worldClass"]=elite
        # Exact tactical slot as supplied; normalize explicitly authorized aliases for 2001-02.
        slotnorm={"LCB":"CB","RCB":"CB","LM":"LW","RM":"RW","LCM":"CM","RCM":"CM","LS":"ST","RS":"ST"}
        xi=[]
        for l in lines:
            v=split(l)
            if len(v)>=3 and v[0] in positions+list(slotnorm) and v[1] in by:
                slot,id=v[:2]; primary=by[id]["position"]
                declared=v[2] if s=="2001-02" else v[3].split("=")[-1] if len(v)>3 else primary
                assert declared==primary,(id,declared,primary)
                pos=slotnorm.get(slot,slot)
                xi.append(dict(playerId=id,position=pos,displayPosition=pos,actualPosition=primary,seasonPrimaryPosition=primary,reason="독립 최종 평가 원문의 확정 Best XI: "+auditpath))
        assert len(xi)==11 and len({x["playerId"] for x in xi})==11
        d["bestXi"]=xi; d["meta"]["formation"]="4-4-2"
        d["meta"].setdefault("bestXiReview",{}).update(formation="4-4-2",note="Independent final editorial decision; separate approval status unchanged.",source=auditpath)
        d["meta"]["candidateCount"]=len(d["players"])
        if "candidatePoolCount" in d["meta"].get("playerCandidateReview",{}): d["meta"]["playerCandidateReview"]["candidatePoolCount"]=len(d["players"])
        d["meta"]["independentFinalEvaluation"]=dict(status="COMPLETE",source= auditpath,sourceCommitSha=commit,sourceBlobSha=blob,baseCommitSha=base,evaluatedPlayers=total,records=len(d["players"]),addedIds=sorted(missing),transferRecords=sorted(transfer),managers=nmgr,topClass=ntop,elite=nelite)
        # Manager identities and match counts, exact final rankings.
        mgr=[]
        for l in lines:
            v=split(l); row=None
            if s in ["1999-00","2001-02"] and len(v)>=7 and v[0].isdigit() and v[1] in tiers and v[2].startswith("m-"):
                rank,tier,id=v[:3]; team=v[4] if s=="1999-00" else v[3]; reason="|".join(v[6:] if s=="1999-00" else v[7:]); row=dict(id=id,team=team,tier=tier,rank=int(rank),reason=reason)
            elif s=="2000-01" and len(v)>=7 and v[0].startswith("m-") and v[4] in tiers and v[5].isdigit():
                row=dict(id=v[0],team=v[1],tier=v[4],rank=int(v[5]),reason="|".join(v[6:]))
            elif s=="2002-03" and len(v)>=6 and v[0].startswith("m-") and " => " in v[3]:
                tier,rank=v[3].split(" => ")[1].split("/");row=dict(id=v[0],team=v[2],tier=tier,rank=int(rank),reason="|".join(v[5:]))
            elif s=="2003-04" and len(v)>=8 and v[0].startswith("m-") and "기존 통합" in v[4]:
                tier,rank=v[4].split(" -> ")[1].split("/");row=dict(id=v[0],team=v[2],tier=tier,rank=int(rank),tactic=v[5],reason=v[6])
            if row: mgr.append(row)
        assert len(mgr)==nmgr and [x["rank"] for x in mgr]==list(range(1,nmgr+1))
        best=re.search(r"Best Manager:\s*(m-[\w-]+)",p)[1]; assert mgr[0]["id"]==best
        ed=a["editions"][key]; oldmgr={(x["id"],x["team"]):x for x in ed["rankings"]}
        assert set(oldmgr)=={(x["id"],x["team"]) for x in mgr},"manager identity change"
        evaluations=[]
        for x in mgr:
            id,team=x["id"],x["team"]
            assert id in master and team in m["eligibleTeams"]
            count=sum(id in side.get("managers",[]) and side["team"]==team for game in m["matches"] for side in [game["home"],game["away"]])
            assert count>=11,(id,team,count)
            prev=copy.deepcopy(oldmgr[(id,team)]); prev.update(x,status=ed["status"],finalDecision=True)
            prev.setdefault("tactic","세부 전술은 독립 평가 원문 참조.")
            prev["sources"]=list(dict.fromkeys((prev.get("sources") or [])+[url]))
            prev.pop("bestManager",None)
            if x["rank"]==1: prev["bestManager"]=True
            evaluations.append(prev)
        m["evaluations"]=evaluations; ed["rankings"]=copy.deepcopy(evaluations)
        ed["context"]="독립 최종 평가 원문의 확정 상대평가. 해당 국내 리그 시즌 100%, 별도 승인 상태 보존."
        # New World Manager eligibility is a held candidate only, never a new integrated evaluation.
        world=a["world"][s]; competitions=["premierleague","laliga","seriea","bundesliga","ligue1","ucl","uel","uecl"]
        candidates={x["id"] for c in competitions for x in a["editions"].get(c+"-"+s,{}).get("rankings",[]) if x["tier"] in tiers[:4]}
        covered={x["id"] for k in ["rankings","notSelected","held"] for x in world.get(k,[])}
        assert not covered-candidates,("World manager source lost",covered-candidates)
        newworld=sorted(candidates-covered)
        for id in newworld:
            x=next(x for x in evaluations if x["id"]==id and x["tier"] in tiers[:4])
            world.setdefault("held",[]).append(dict(id=id,team=x["team"],status="pending_independent_world_review",competitions=[c for c in competitions if any(z["id"]==id and z["tier"] in tiers[:4] for z in a["editions"].get(c+"-"+s,{}).get("rankings",[]))],reason="국내 대회 확정 평가에 따른 신규 통합 후보 자격. 별도 통합 평가 전까지 티어·순위 미부여.",sources=x["sources"]))
        assert all(a["world"][y]==olda["world"][y] for y in a["world"] if y!=s)
        assert all(world[k]==olda["world"][s][k] for k in olda["world"][s] if k!="held")
        # Player source eligibility only: existing independent World rating records untouched.
        wi=collections.defaultdict(set)
        for rec in ratings["seasons"][s]:
            id=rec[0]; person=ratings["players"][id]; born=ratings.get("identityEvidence",{}).get(id,{}).get("born") or person[2]
            if born: wi[(norm(person[1]),born)].add(id)
        def source_row(id,qualified):
            x=now[id]; return dict(sourceId=id,nameOriginal=x.get("nameOriginal") or x["name"],born=x.get("born"),club=x["club"],position=x["position"],competitionTier=x["tier"],competitionRank=x["rank"],qualified=qualified)
        linked=[]; pending=[]
        for id in top:
            row=source_row(id,True); row["newlyEligible"]=id not in oldtop
            ids=wi[(norm(row["nameOriginal"]),row["born"])]
            if len(ids)==1: row.update(worldId=next(iter(ids)),status="linked_existing_world_rating_unchanged"); linked.append(row)
            else: row["status"]="pending_world_identity_or_rating_review"; pending.append(row)
        removed=[source_row(id,False) for id in sorted(oldtop-set(top))]
        w["meta"].setdefault("pendingCompetitionCandidateSync",{})[key]=dict(source=dp,baselineCommit=base,season=s,eligibleSourcePlayers=ntop,newlyEligibleSourcePlayers=len(set(top)-oldtop),removedEligibleSourcePlayers=len(removed),existingCandidateIdentityMatches=len(linked),linked=linked,pending=pending,removed=removed,note="Only competition source qualification metadata changed; independent WORLD ratings, selections and Hall of Fame preserved.")
        check=copy.deepcopy(w); del check["meta"]["pendingCompetitionCandidateSync"][key]; assert check==oldw
        assert all(d[k]==oldd[k] for k in oldd if k not in ["players","bestXi","competitionTopClass","worldClass","meta"])
        assert all(m[k]==oldm[k] for k in oldm if k!="evaluations")
        assert all(a["editions"][k]==olda["editions"][k] for k in a["editions"] if k!=key)
        write(dp,d);write(mp,m);write(ap,a);write(wp,w)
        P(auditpath).write_text("\n".join(z.rstrip() for z in lines)+"\n\nAPPLIED USER AUTHORIZATION: Anders Svensson B+ CM 13 -> 12; Edu B CM 12 -> 13. Original source retained above.\n")
        # Update obsolete exact snapshot assertions to the explicit final source counts only.
        if P(test).exists():
            t=P(test).read_text()
            def replace(old,new):
                global t
                assert t.count(old)==1,(test,old)
                t=t.replace(old,new)
            if s=="1999-00":
                replace('d.players?.length!==145','d.players?.length!==146')
                replace('Expected 145 final-decision season records','Expected 146 final-decision season records')
                replace('length!==145||d.players.filter(p=>p.rank!=null).length!==144','length!==146||d.players.filter(p=>p.rank!=null).length!==145')
            elif s=="2000-01": replace('wc!==18||top!==56','wc!==17||top!==62')
            elif s=="2001-02": replace('wc!==19||top!==59','wc!==20||top!==60')
            elif s=="2002-03":
                replace('d.players?.length!==132','d.players?.length!==134')
                replace('Expected 132 independently reselected players','Expected 134 independently reselected players')
                replace('wc!==17||lt!==53','wc!==17||lt!==54')
            if s=="2002-03":
                replace('if(clubpos[ck]>(["CB","CM","ST"].includes(p.position)?3:2))','if(clubpos[ck]>(["manutd/CB","mancity/CB","newcastle/CB"].includes(ck)?4:(["CB","CM","ST"].includes(p.position)?3:2)))')
                # Only the three explicit final source CB pools are exceptions; assert exact identities.
                expected={c:sorted(x["id"] for x in rows if x["club"]==c and x["position"]=="CB") for c in ("manutd","mancity","newcastle")}
                assert all(len(v)==4 for v in expected.values())
                t += "\\n// Exact source-authorized four-CB pools; no general quota relaxation.\\nconst finalCBPools="+json.dumps(expected)+";\\nfor(const [club,expected] of Object.entries(finalCBPools)){if(JSON.stringify(d.players.filter(p=>p.club===club&&p.position===\"CB\").map(p=>p.id).sort())!==JSON.stringify(expected)){console.error(\"Unexpected final CB pool\",club);process.exitCode=1;}}\\n"
            P(test).write_text(t)
            subprocess.run(["node",test],check=True)
        receipts.append(dict(schema="football-archive-applied-v1",competition="premierleague",season=s,sourceBranch="archive-eval/"+key,sourcePath=sp,sourceBlobSha=blob,sourceCommitSha=commit,baseCommitSha=base,status="APPLIED",verificationSummary=dict(players=total,records=len(d["players"]),added=nadd,excluded=0,managers=nmgr,bestXi=11,bestManager=best,topClass=ntop,sourceValues="exact except user-authorized CM rank swap",userAuthorizedOverrides=overrides,sourceSpecifiedCBPoolExceptions=["manutd/CB","mancity/CB","newcastle/CB"],worldIndependentRatings="unchanged",newWorldManagerHeld=newworld,candidateGained=len(set(top)-oldtop),candidateRemoved=len(removed))))
        print("STAGED",key,total,nmgr,ntop,flush=True)
    except Exception as e:
        for path,data in backup.items():
            if data is not None: P(path).write_bytes(data)
            elif P(path).exists(): P(path).unlink()
        traceback.print_exc()
        failures.append({"key":key,"error":str(e)})
        print("HELD",key,repr(e),flush=True)
P("/tmp/pl-receipts.json").write_text(json.dumps(receipts))
P("/tmp/pl-failures.json").write_text(json.dumps(failures))
assert receipts,"No validated seasons"
print("SEASON STAGING COMPLETE",len(receipts),failures,flush=True)
